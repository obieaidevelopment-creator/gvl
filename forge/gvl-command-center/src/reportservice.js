// T-042 P1 Stage 1 — the generic reporting engine backend. runReport(reportDef) ORCHESTRATES
// the already-deployed foundation (GATE-CRITICAL #1 — reuse, do NOT rebuild):
//   - lib/scope.resolveScope + buildScopedJql — fail-closed resolve, injection-safe AND-compose,
//     ORDER BY stripped (the T-010 validated sink).
//   - metricservice.searchJqlAsUser + userFetchFilter — the asUser paginated fetch-then-reduce
//     primitive + the injected asUser filter fetch. asUser ONLY (never asApp) for issue VALUES.
//   - lib/aggregate.aggregate — the pure reducer (the only genuinely-new logic).
// runReport touches @forge/* NOWHERE — all issue-value I/O is delegated to the asUser primitives.
// listFields fetches field METADATA asApp (global, non-user-scoped) behind a live scope-probe.
import api, { route } from '@forge/api';
import { resolveScope, buildScopedJql } from './lib/scope';
import { searchJqlAsUser, userFetchFilter, approxCountAsUser } from './metricservice';
import { aggregate, bandOf } from './lib/aggregate';
import { bucketWindows, todayIso, shiftIso, monthsAgoIso } from './lib/series';

// runReport always passes its OWN cap explicitly so it can never silently inherit the
// searchJqlAsUser default (2000) and under-report meta.truncated (GATE-CRITICAL #2; Q-027).
const CAP = 5000;

// T-042 P1b — a Jira field id: letters/digits/underscore only (created, resolutiondate,
// customfield_10012). This is the SAME identifier guard sourceToScopeConfig uses for projectKey.
// dim.field is the ONLY reportDef-originated value that reaches JQL composition (via the date
// sink), so it is guarded here BEFORE it can become dateWindow.field.
const FIELD_ID = /^[A-Za-z0-9_]+$/;

// Resolve a date dimension to its ordered list of [start,end] ISO windows. Absolute range wins;
// otherwise a rolling last-N (default N=10, Q-025) anchored on OUR todayIso()/shiftIso() (Date
// arithmetic → strict ISO, never caller text). bucketWindows re-validates every bound (GUARD #1).
function windowsFor(dim) {
  const interval = dim.bucket === 'month' || dim.bucket === 'day' ? dim.bucket : 'week';
  if (dim.range) return bucketWindows({ start: dim.range.start, end: dim.range.end, interval });
  const n = Number.isInteger(dim.windows) && dim.windows > 0 ? dim.windows : 10;
  const end = todayIso();
  // Month anchors to a CALENDAR boundary (first of the month N-1 months back) → exactly N months.
  // Week/day use fixed-step arithmetic, which is exact for those intervals (N full buckets ending
  // today). Both feed bucketWindows, which re-validates every bound (GUARD #1).
  const start = interval === 'month'
    ? monthsAgoIso(end, n - 1)
    : shiftIso(end, -(n * (interval === 'week' ? 7 : 1) - 1));
  return bucketWindows({ start, end, interval });
}

// A source is the population selector (asUser). Map it to a scopeConfig for resolveScope. The
// 'project' shortcut composes "project = <key>" — the key is identifier-validated so it can
// never carry JQL; an unsafe key returns null → fail-closed (no search fires).
function sourceToScopeConfig(source) {
  if (!source || typeof source !== 'object') return null;
  if (source.type === 'filter') return { type: 'filter', filterId: source.filterId };
  if (source.type === 'jql') return { type: 'jql', jql: source.jql };
  if (source.type === 'project') {
    const key = source.projectKey;
    if (!key || typeof key !== 'string' || !/^[A-Za-z0-9_]+$/.test(key)) return null;
    return { type: 'jql', jql: `project = ${key}` };
  }
  return null;
}

// Spine ships 0-dim (scalar), 1-dim field-kind (series), and 2-dim field×field (matrix, T-042 P1c).
// Two spine dims are carried; a 3rd+ is Phase B (dropped here).
function spineDimensions(dimensions) {
  return Array.isArray(dimensions) ? dimensions.slice(0, 2) : [];
}

// shapeOf is the BACKEND half of the Path-2 guard: 'matrix' IFF ≥2 spine dims AND EVERY dim is
// kind:'field' (non-time). Any time-involving 2-dim combo falls through to 'series' — honest, since
// the time path genuinely computes a 1-dim series; the shape LABEL must never disagree with the data.
function shapeOf(dimensions) {
  if (dimensions.length >= 2 && dimensions.every((d) => d && d.kind === 'field')) return 'matrix';
  return dimensions.length >= 1 ? 'series' : 'scalar';
}

// Empty (fail-closed) data per shape: scalar → { value, band }; series AND matrix → [] (an ARRAY).
// A matrix fail must NEVER carry scalar-shaped data under a matrix label (see fail() for row/colOrder).
function emptyData(shape) {
  if (shape === 'scalar') return { value: null, band: null };
  return [];
}

// The minimal field set to fetch: the measure field (unless count) + the dimension field. A
// scalar count needs no field data, but we NEVER send fields:[] — every deployed search call
// passes a populated list, so a scalar count fetches a single cheap system field ('issuetype').
// fields only controls the data returned PER issue, never which issues match, so the count is
// unaffected — this just keeps the request shape identical to the tested/deployed search path.
function requiredFields(measure, dimensions) {
  const set = new Set();
  if (measure && measure.agg && measure.agg !== 'count' && measure.field) set.add(measure.field);
  for (const d of dimensions) if (d && d.field) set.add(d.field);
  return set.size ? [...set] : ['issuetype'];
}

function fail(shape, base, error) {
  const out = {
    ...base,
    shape,
    data: emptyData(shape),
    meta: { count: 0, truncated: false, error, generatedAt: new Date().toISOString() },
  };
  // A matrix envelope must stay coherent even on the fail path — empty axes, never absent.
  if (shape === 'matrix') { out.rowOrder = []; out.colOrder = []; }
  return out;
}

export async function runReport(reportDef) {
  const rd = reportDef || {};
  const measure = rd.measure || {};
  const dimensions = spineDimensions(rd.dimensions);
  const shape = shapeOf(dimensions);
  const thresholds = rd.thresholds || null;
  // NOTE: rd.filters[] is carried in the serializable reportDef but is NOT interpolated into JQL
  // in the spine — a bespoke {field,op,value}→JQL composer would be a NEW injection sink, which
  // GATE-CRITICAL #1 forbids. filter refinement is Phase B (safe date filters would route through
  // buildScopedJql's dateWindow arg, reusing the validated dateClause/isIsoDate sink verbatim).
  const base = {
    ok: true,
    viz: rd.viz || null,
    thresholds,
    target: rd.target ?? null,
  };

  const scopeConfig = sourceToScopeConfig(rd.source);
  if (!scopeConfig) return fail(shape, base, 'scope');

  // Resolve the source → baseJql as the INVOKING USER (the filter path uses asUser via
  // userFetchFilter). Fail-closed: any resolve failure → no-data envelope (never throw/leak).
  const scopeResult = await resolveScope(scopeConfig, userFetchFilter);
  if (!scopeResult.ok) return fail(shape, base, 'scope');

  // ── T-042 P1b — date-bucket (time-kind) dimension: line-over-TIME ─────────────────────────
  // A dimensions[0] of { kind:'date' } is a rolling/absolute time-series. Bucketing happens in
  // JQL — ONE windowed asUser read PER bucket — so truncation is CONFINED to a bucket, never
  // smeared across a single capped population. This branch is ADDITIVE and returns early; the
  // existing scalar/field-series path below is byte-identical for every non-date input.
  const timeDim = dimensions[0];
  if (timeDim && timeDim.kind === 'date') {
    // Fail-closed BEFORE any search: a bad field id (the one reportDef→JQL exposure) or a bad/
    // empty window list → no_data, no search fired (never a silent field-group-by reinterpret).
    if (typeof timeDim.field !== 'string' || !FIELD_ID.test(timeDim.field)) {
      return fail('series', base, 'no_data');
    }
    const windows = windowsFor(timeDim);
    if (!windows.length) return fail('series', base, 'no_data');

    const isCount = (measure.agg || 'count') === 'count';
    const bucketFields = requiredFields(measure, []); // measure field only — bucketing is in JQL
    const points = [];
    let degraded = false;
    let total = 0;
    for (const w of windows) {
      // Bounds reach JQL ONLY through the validated dateClause/isIsoDate sink (GUARD #2). No new
      // date composer: the window is our own ISO, the source stays parens-contained.
      const bucketJql = buildScopedJql(scopeResult.baseJql, undefined, {
        start: w.start, end: w.end, field: timeDim.field,
      });
      let value;
      if (isCount) {
        value = await approxCountAsUser(bucketJql);              // one approx-count per bucket, fail-closed → null
        if (Number.isFinite(value)) total += value;
      } else {
        const bucketIssues = await searchJqlAsUser(bucketJql, bucketFields, CAP);
        if (bucketIssues == null) { value = null; }                             // failed read → null (gap)
        else if (bucketIssues.length >= CAP) { value = null; degraded = true; } // truncation confined → null point
        else { value = aggregate(bucketIssues, measure, [], thresholds).data.value; total += bucketIssues.length; }
      }
      points.push({ label: w.label, value, band: bandOf(value, thresholds) });
    }
    // Every bucket null → every windowed read failed (or all-null numeric) → honest "No data",
    // never a fabricated all-zero band (the T-027/029/030 spine, carried into the time dimension).
    if (points.every((p) => p.value == null)) return fail('series', base, 'no_data');
    return {
      ...base,
      shape: 'series',
      data: points,
      meta: { count: total, truncated: degraded, generatedAt: new Date().toISOString() },
    };
  }

  // Compose the final JQL through the validated sink (parens-contains the source, strips ORDER
  // BY). No extra clause in the spine (filters[] deferred; no date window without a time dim).
  const jql = buildScopedJql(scopeResult.baseJql, undefined, undefined);
  const fields = requiredFields(measure, dimensions);

  // Fetch as the invoking user, cap-honest. null → the read FAILED → no-data (never aggregate([]),
  // which would fabricate a real 0). [] → a genuine empty population → aggregate honours it.
  const issues = await searchJqlAsUser(jql, fields, CAP);
  if (issues == null) return fail(shape, base, 'no_data');

  const result = aggregate(issues, measure, dimensions, thresholds);
  // Either the fetch hit the cap OR the matrix grid clipped (per-axis top-N / cell cap) → truncated.
  const truncated = issues.length >= CAP || !!result.truncated;
  const envelope = {
    ...base,
    shape: result.shape,
    data: result.data,
    meta: { count: issues.length, truncated, generatedAt: new Date().toISOString() },
  };
  // A matrix result rides its ordered axes on the envelope (scalar/series have none — additive).
  if (result.shape === 'matrix') {
    envelope.rowOrder = result.rowOrder;
    envelope.colOrder = result.colOrder;
  }
  return envelope;
}

// listFields (§4.7) — the builder's field catalog. Field METADATA is global (not user-scoped),
// so it is fetched asApp. A live scope-probe defers cleanly (Q-026): if read:jira-work proves
// insufficient for GET /field the endpoint 403s (or the fetch throws) → { ok:false,
// error:'field_catalog_scope' }, and the builder falls back to a manual field-id entry. The
// spine adds NO new manifest scope; whether read:field:jira is needed is an OWNER decision.
export async function listFields() {
  let res;
  try {
    res = await api.asApp().requestJira(route`/rest/api/3/field`, {
      headers: { Accept: 'application/json' },
    });
  } catch (e) {
    return { ok: false, error: 'field_catalog_scope' }; // no context / no scope → defer
  }
  if (!res.ok) return { ok: false, error: 'field_catalog_scope' }; // 403/any non-2xx → defer
  let json = null;
  try { json = await res.json(); } catch (e) { json = null; }
  const arr = Array.isArray(json) ? json : [];
  const fields = arr.map((f) => {
    const type = (f && f.schema && f.schema.type) || null;
    return { id: f.id, name: f.name, type, aggregatable: type === 'number' };
  });
  return { ok: true, fields };
}
