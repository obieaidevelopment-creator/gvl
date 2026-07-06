// T-042 P1 Stage 1 — aggregate(): the pure reducer at the heart of the generic reporting
// engine. This is the ONLY genuinely-new backend logic (GATE-CRITICAL #1): the asUser fetch,
// the injection sink, and scope resolution are all REUSED from the deployed foundation
// (metricservice.searchJqlAsUser / lib/scope) — aggregate never touches Jira or @forge/*.
//
// NO @forge/* imports. band() is reused from the pure registry (no rebuild).
import { band } from './registry';

// Read a field value off a search issue ({ fields: { <key>: value } }).
function rawFieldValue(issue, field) {
  return issue && issue.fields ? issue.fields[field] : undefined;
}

// Normalise a (possibly object-valued) field to a display/grouping label. Jira select fields
// carry .value, priority/status/issuetype carry .name, user fields carry .displayName. When
// forDistinct is true a genuinely-null value returns null so it is IGNORED (countDistinct /
// distinctness); otherwise a null groups under the explicit "(none)" bucket.
function labelOf(v, forDistinct) {
  const none = forDistinct ? null : '(none)';
  if (v == null) return none;
  const t = typeof v;
  if (t === 'string' || t === 'number' || t === 'boolean') return String(v);
  if (t === 'object') {
    if (v.value != null) return String(v.value);
    if (v.name != null) return String(v.name);
    if (v.displayName != null) return String(v.displayName);
    if (v.key != null) return String(v.key);
  }
  return none;
}

// Collect the finite-numeric measure values, dropping null/absent/non-numeric. A genuine 0
// is a real value and is KEPT (Number.isFinite(0) === true) — the T-027/029/030 invariant.
function numericValues(issues, field) {
  const out = [];
  for (const it of issues) {
    const v = rawFieldValue(it, field);
    let n = null;
    if (typeof v === 'number' && Number.isFinite(v)) {
      n = v;
    } else if (v != null && v !== '' && typeof v !== 'object') {
      const parsed = Number(v);
      if (Number.isFinite(parsed)) n = parsed;
    }
    if (n != null) out.push(n);
  }
  return out;
}

function distinctCount(issues, field) {
  const seen = new Set();
  for (const it of issues) {
    const key = labelOf(rawFieldValue(it, field), true);
    if (key != null) seen.add(key);
  }
  return seen.size;
}

// Apply the measure over ONE population of issues.
//   count        → population size. A genuinely-empty population = a REAL 0 (kept).
//   countDistinct→ unique non-null values. Empty = a REAL 0.
//   sum/avg/min/max → over the non-null numeric field values; an EMPTY population OR an
//                     all-null field → null, NOT a fabricated 0 (the false-band bug this kills).
function applyMeasure(issues, measure) {
  const agg = measure && measure.agg;
  if (agg === 'count') return issues.length;
  if (agg === 'countDistinct') return distinctCount(issues, measure && measure.field);
  const nums = numericValues(issues, measure && measure.field);
  if (nums.length === 0) return null; // empty / all-null → null (never a fabricated 0)
  if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === 'min') return Math.min(...nums);
  if (agg === 'max') return Math.max(...nums);
  return null; // unknown agg — future-proofing (formula is Phase B)
}

// Band a value via the reused registry band(). thresholds may carry a `direction` ('lower' |
// 'higher'); absent thresholds/direction or a non-finite value → null (no band = "no data").
// Exported (T-042 P1b) so reportservice's date-bucket count path can band an approx-count value
// directly (no issues array to feed aggregate(...,[])) — same band(), reused not rebuilt.
export function bandOf(value, thresholds) {
  return thresholds ? band(value, thresholds, thresholds.direction) : null;
}

// Order + trim a series. sort:'value' → descending by value (nulls last); 'asc'/'desc' → by
// label; absent → first-seen insertion order. limit → top-N after sorting.
function sortAndLimit(points, dim) {
  const sort = dim && dim.sort;
  let out = points.slice();
  if (sort === 'value') {
    const key = (p) => (p.value == null ? -Infinity : p.value);
    out.sort((a, b) => key(b) - key(a));
  } else if (sort === 'asc') {
    out.sort((a, b) => (a.label < b.label ? -1 : (a.label > b.label ? 1 : 0)));
  } else if (sort === 'desc') {
    out.sort((a, b) => (a.label < b.label ? 1 : (a.label > b.label ? -1 : 0)));
  }
  const limit = dim && Number.isInteger(dim.limit) && dim.limit > 0 ? dim.limit : null;
  return limit ? out.slice(0, limit) : out;
}

// T-042 P1c — a total cell cap (rows × cols) layered ON TOP of each axis's own top-N. A realistic
// high-cardinality pair (assignee × status ≈ 50×15 = 750) fits under it; beyond the cap the grid is
// clipped (columns first, then rows) and `truncated` is set. Bounds a runaway grid so a pathological
// pair can never materialize an unbounded pivot.
const MATRIX_CELL_CAP = 1000;

// Order + top-N a matrix axis by REUSING the 1-dim sortAndLimit: feed each label's MARGINAL measure
// (applyMeasure over that row/col's whole cross-axis population) as the point value. So sort:'value'
// orders by the marginal total — the row-total / col-total for count·sum, and the sensible row-level
// value for avg·min·max (a literal "sum of the measure" is meaningless there) — and sort:'asc'/'desc'
// order by label, IDENTICAL to the 1-dim series rule. Invents no new axis rule.
function axisOrder(labels, dim, marginalOf) {
  const points = labels.map((label) => ({ label, value: marginalOf(label) }));
  return sortAndLimit(points, dim).map((p) => p.label);
}

// 2-dim matrix (Path-1 field×field): nest the single population by row dim → col dim → applyMeasure
// per cell. DENSE — every rowOrder×colOrder cell is materialized (the pivot needs the blanks); an
// unobserved combo is applyMeasure([]), honouring the SAME null-split as the 1-dim path (count/
// countDistinct → a REAL 0, sum/avg/min/max → null). Cells carry NO band (heatmap banding is P1c-2).
function matrix(list, measure, rowDim, colDim) {
  const rowMap = new Map(); // rowLabel → Map(colLabel → issues[])
  const colSeen = new Set(); // first-seen column order
  for (const it of list) {
    const rLabel = labelOf(rawFieldValue(it, rowDim.field), false);
    const cLabel = labelOf(rawFieldValue(it, colDim.field), false);
    if (!rowMap.has(rLabel)) rowMap.set(rLabel, new Map());
    const cMap = rowMap.get(rLabel);
    if (!cMap.has(cLabel)) cMap.set(cLabel, []);
    cMap.get(cLabel).push(it);
    colSeen.add(cLabel);
  }
  // Marginal (cross-axis) populations for axis ordering.
  const rowMarginal = (r) => {
    const cMap = rowMap.get(r); const out = [];
    if (cMap) for (const arr of cMap.values()) out.push(...arr);
    return out;
  };
  const colMarginal = (c) => {
    const out = [];
    for (const cMap of rowMap.values()) { const arr = cMap.get(c); if (arr) out.push(...arr); }
    return out;
  };
  const allRows = [...rowMap.keys()];
  const allCols = [...colSeen];
  let rowOrder = axisOrder(allRows, rowDim, (r) => applyMeasure(rowMarginal(r), measure));
  let colOrder = axisOrder(allCols, colDim, (c) => applyMeasure(colMarginal(c), measure));

  // truncated when a per-axis top-N clipped OR the total cell cap clips the grid.
  let truncated = rowOrder.length < allRows.length || colOrder.length < allCols.length;
  if (rowOrder.length * colOrder.length > MATRIX_CELL_CAP) {
    truncated = true;
    const maxCols = Math.max(1, Math.floor(MATRIX_CELL_CAP / rowOrder.length));
    if (colOrder.length > maxCols) colOrder = colOrder.slice(0, maxCols);
    if (rowOrder.length * colOrder.length > MATRIX_CELL_CAP) {
      const maxRows = Math.max(1, Math.floor(MATRIX_CELL_CAP / colOrder.length));
      rowOrder = rowOrder.slice(0, maxRows);
    }
  }

  const data = [];
  for (const r of rowOrder) {
    const cMap = rowMap.get(r);
    for (const c of colOrder) {
      const cellIssues = (cMap && cMap.get(c)) || [];
      data.push({ row: r, col: c, value: applyMeasure(cellIssues, measure) });
    }
  }
  return {
    shape: 'matrix', data, rowOrder, colOrder, truncated,
  };
}

// aggregate(issues, measure, dimensions, thresholds) -> { shape, data }
//   0 dims → { shape:'scalar', data:{ value, band } }
//   1 dim  → { shape:'series', data:[{ label, value, band }] }  (field-kind group-by)
//   2 field dims → { shape:'matrix', data:[{ row, col, value }], rowOrder, colOrder, truncated } (P1c)
// A no-measure "rows" table is Phase B.
export function aggregate(issues, measure, dimensions, thresholds) {
  const list = Array.isArray(issues) ? issues : [];
  const dims = Array.isArray(dimensions) ? dimensions : [];

  if (dims.length === 0) {
    const value = applyMeasure(list, measure);
    return { shape: 'scalar', data: { value, band: bandOf(value, thresholds) } };
  }

  // 2-dim matrix — Path-1 field×field ONLY. A date-kind on EITHER axis is Path-2 (time×field, NOT
  // this slice): it falls THROUGH to the 1-dim field series over dims[0]. This keeps the shape
  // LABEL in lock-step with the data — aggregate NEVER returns shape:'matrix' over series-shaped
  // data (the advisor-flagged correctness invariant; belt-and-suspenders with reportservice.shapeOf).
  if (dims.length >= 2) {
    const rowDim = dims[0];
    const colDim = dims[1];
    const anyDate = (rowDim && rowDim.kind === 'date') || (colDim && colDim.kind === 'date');
    if (!anyDate) return matrix(list, measure, rowDim, colDim);
    // date-involving 2-dim combo → fall through to the 1-dim path below (an honest 1-dim series).
  }

  // 1-dim field-kind series: group by the dimension field value, measure per group.
  const dim = dims[0];
  // Defence-in-depth (T-042 P1b): a date-kind (time-bucket) dimension is owned UPSTREAM by
  // reportservice, which runs one windowed search per bucket and assembles the ordered series.
  // It must never reach this field group-by — that would labelOf raw datetime strings into
  // hundreds of singleton buckets. Short-circuit to an empty series (the real one is built
  // upstream; a direct caller gets an honest "no data", never a garbage per-datetime series).
  if (dim && dim.kind === 'date') return { shape: 'series', data: [] };
  const groups = new Map(); // label (insertion-ordered) -> issues[]
  for (const it of list) {
    const label = labelOf(rawFieldValue(it, dim.field), false);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(it);
  }
  const points = [];
  for (const [label, groupIssues] of groups) {
    const value = applyMeasure(groupIssues, measure);
    points.push({ label, value, band: bandOf(value, thresholds) });
  }
  return { shape: 'series', data: sortAndLimit(points, dim) };
}
