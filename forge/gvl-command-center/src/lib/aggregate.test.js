import { describe, it, expect } from 'vitest';
import { aggregate, bandOf } from './aggregate';

// T-042 P1 Stage 1 — aggregate(): the pure reducer at the heart of the generic reporting
// engine. NO @forge/*; fully testable in isolation. Two shapes ship in the spine:
//   0 dims → scalar { shape:'scalar', data:{ value, band } }
//   1 dim  → series { shape:'series', data:[{ label, value, band }] }  (field-kind)
// The correctness heart is the T-027/029/030 null-honoring split:
//   count/countDistinct of a genuinely-empty population = a REAL 0 (kept),
//   sum/avg/min/max over an empty OR all-null field = null (never a fabricated 0).

// Build an issue with the given fields object.
const issue = (fields) => ({ fields });
// numeric-field issues on key 'sp'
const sp = (v) => issue({ sp: v });

describe('aggregate — 0-dim scalar: measure over the whole population', () => {
  it('count → population size, real number', () => {
    const out = aggregate([sp(1), sp(2), sp(3)], { agg: 'count' }, []);
    expect(out.shape).toBe('scalar');
    expect(out.data.value).toBe(3);
  });

  it('sum → total over the measure field (ignores null/absent)', () => {
    const out = aggregate([sp(10), sp(20), sp(30), issue({})], { agg: 'sum', field: 'sp' }, []);
    expect(out.data.value).toBe(60);
  });

  it('avg → arithmetic mean over the non-null numeric values', () => {
    const out = aggregate([sp(10), sp(20), sp(30)], { agg: 'avg', field: 'sp' }, []);
    expect(out.data.value).toBe(20);
  });

  it('min / max → over the non-null numeric values', () => {
    expect(aggregate([sp(5), sp(2), sp(9)], { agg: 'min', field: 'sp' }, []).data.value).toBe(2);
    expect(aggregate([sp(5), sp(2), sp(9)], { agg: 'max', field: 'sp' }, []).data.value).toBe(9);
  });

  it('countDistinct → number of unique non-null values (dups collapse, nulls ignored)', () => {
    const out = aggregate(
      [issue({ mod: 'CVI' }), issue({ mod: 'CVI' }), issue({ mod: ' SG' }), issue({ mod: null }), issue({})],
      { agg: 'countDistinct', field: 'mod' }, [],
    );
    expect(out.data.value).toBe(2);
  });

  it('countDistinct reads .value/.name/.displayName from object-valued fields', () => {
    const out = aggregate(
      [issue({ mod: { value: 'CVI' } }), issue({ mod: { value: 'CVI' } }), issue({ mod: { value: 'GG' } })],
      { agg: 'countDistinct', field: 'mod' }, [],
    );
    expect(out.data.value).toBe(2);
  });
});

describe('aggregate — null-honoring split (T-027/029/030): empty vs fabricated 0', () => {
  it('count of a genuinely-empty population → a REAL 0 (kept, not nulled)', () => {
    const out = aggregate([], { agg: 'count' }, []);
    expect(out.data.value).toBe(0);
  });

  it('countDistinct of an empty population → a REAL 0', () => {
    expect(aggregate([], { agg: 'countDistinct', field: 'mod' }, []).data.value).toBe(0);
  });

  it('sum over an EMPTY population → null (NOT a fabricated 0)', () => {
    expect(aggregate([], { agg: 'sum', field: 'sp' }, []).data.value).toBeNull();
  });

  it('sum over an ALL-NULL / all-absent field → null (NOT 0)', () => {
    const out = aggregate([issue({ sp: null }), issue({}), issue({ sp: undefined })], { agg: 'sum', field: 'sp' }, []);
    expect(out.data.value).toBeNull();
  });

  it('avg / min / max over an all-null field → null', () => {
    const all = [issue({ sp: null }), issue({})];
    expect(aggregate(all, { agg: 'avg', field: 'sp' }, []).data.value).toBeNull();
    expect(aggregate(all, { agg: 'min', field: 'sp' }, []).data.value).toBeNull();
    expect(aggregate(all, { agg: 'max', field: 'sp' }, []).data.value).toBeNull();
  });

  it('a genuine numeric 0 in the data is preserved — sum([0]) → 0, not null', () => {
    expect(aggregate([sp(0)], { agg: 'sum', field: 'sp' }, []).data.value).toBe(0);
    expect(aggregate([sp(0), sp(0)], { agg: 'min', field: 'sp' }, []).data.value).toBe(0);
  });
});

describe('aggregate — 1-dim field-kind series: group-by then measure-per-group', () => {
  const rows = [
    issue({ mod: 'CVI', sp: 3 }),
    issue({ mod: 'CVI', sp: 5 }),
    issue({ mod: 'SG', sp: 2 }),
  ];

  it('groups by the dimension field value and counts per group → series shape', () => {
    const out = aggregate(rows, { agg: 'count' }, [{ field: 'mod', kind: 'field' }]);
    expect(out.shape).toBe('series');
    const byLabel = Object.fromEntries(out.data.map((p) => [p.label, p.value]));
    expect(byLabel).toEqual({ CVI: 2, SG: 1 });
  });

  it('applies the measure (sum) per group', () => {
    const out = aggregate(rows, { agg: 'sum', field: 'sp' }, [{ field: 'mod', kind: 'field' }]);
    const byLabel = Object.fromEntries(out.data.map((p) => [p.label, p.value]));
    expect(byLabel).toEqual({ CVI: 8, SG: 2 });
  });

  it('reads object-valued dimension fields via .value (select fields)', () => {
    const out = aggregate(
      [issue({ mod: { value: 'CVI' } }), issue({ mod: { value: 'CVI' } })],
      { agg: 'count' }, [{ field: 'mod', kind: 'field' }],
    );
    expect(out.data).toEqual([{ label: 'CVI', value: 2, band: null }]);
  });

  it('a null dimension value groups under "(none)"', () => {
    const out = aggregate([issue({ mod: null, sp: 1 }), issue({})], { agg: 'count' }, [{ field: 'mod', kind: 'field' }]);
    expect(out.data).toEqual([{ label: '(none)', value: 2, band: null }]);
  });

  it('a group whose measure sums to 0 keeps a REAL 0 point; an all-null-measure group → null point', () => {
    const mixed = [
      issue({ mod: 'ZERO', sp: 0 }),
      issue({ mod: 'NULLS', sp: null }),
      issue({ mod: 'NULLS' }),
    ];
    const out = aggregate(mixed, { agg: 'sum', field: 'sp' }, [{ field: 'mod', kind: 'field' }]);
    const byLabel = Object.fromEntries(out.data.map((p) => [p.label, p.value]));
    expect(byLabel.ZERO).toBe(0); // real zero preserved
    expect(byLabel.NULLS).toBeNull(); // all-null measure group → null, not fabricated 0
  });

  it('sort:"value" orders points descending by value', () => {
    const out = aggregate(rows, { agg: 'count' }, [{ field: 'mod', kind: 'field', sort: 'value' }]);
    expect(out.data.map((p) => p.label)).toEqual(['CVI', 'SG']);
  });

  it('sort:"asc" / "desc" order points by label', () => {
    const asc = aggregate(rows, { agg: 'count' }, [{ field: 'mod', kind: 'field', sort: 'asc' }]);
    expect(asc.data.map((p) => p.label)).toEqual(['CVI', 'SG']);
    const desc = aggregate(rows, { agg: 'count' }, [{ field: 'mod', kind: 'field', sort: 'desc' }]);
    expect(desc.data.map((p) => p.label)).toEqual(['SG', 'CVI']);
  });

  it('limit takes the top-N after sorting', () => {
    const many = [
      issue({ mod: 'A' }), issue({ mod: 'A' }), issue({ mod: 'A' }),
      issue({ mod: 'B' }), issue({ mod: 'B' }),
      issue({ mod: 'C' }),
    ];
    const out = aggregate(many, { agg: 'count' }, [{ field: 'mod', kind: 'field', sort: 'value', limit: 2 }]);
    expect(out.data.map((p) => p.label)).toEqual(['A', 'B']);
  });
});

describe('aggregate — banding via the registry band() (reused, not rebuilt)', () => {
  it('scalar: thresholds + direction present → band computed', () => {
    const t = { good: 5, amber: 15, direction: 'lower' };
    expect(aggregate([sp(1), sp(1), sp(1)], { agg: 'count' }, [], t).data.band).toBe('good');
    const seven = aggregate([sp(1), sp(1), sp(1), sp(1), sp(1), sp(1), sp(1)], { agg: 'count' }, [], t);
    expect(seven.data.band).toBe('amber');
  });

  it('scalar: no thresholds → band null', () => {
    expect(aggregate([sp(1)], { agg: 'count' }, []).data.band).toBeNull();
  });

  it('scalar: a null value is not bandable → band null even with thresholds', () => {
    const t = { good: 5, amber: 15, direction: 'lower' };
    expect(aggregate([], { agg: 'sum', field: 'sp' }, [], t).data.band).toBeNull();
  });

  it('series: each point is banded when thresholds present', () => {
    const t = { good: 5, amber: 15, direction: 'lower' };
    const rows = [issue({ mod: 'LOW' }), issue({ mod: 'HI' }), issue({ mod: 'HI' }),
      issue({ mod: 'HI' }), issue({ mod: 'HI' }), issue({ mod: 'HI' }), issue({ mod: 'HI' })];
    const out = aggregate(rows, { agg: 'count' }, [{ field: 'mod', kind: 'field' }], t);
    const byLabel = Object.fromEntries(out.data.map((p) => [p.label, p.band]));
    expect(byLabel.LOW).toBe('good'); // count 1 <= 5
    expect(byLabel.HI).toBe('amber'); // count 6 in (5,15]
  });
});

// T-042 P1b — the date-kind (time-bucket) dimension is owned by reportservice (one windowed
// search per bucket); aggregate stays the per-bucket SCALAR reducer. This defensive guard
// ensures a date dim can NEVER fall into the field group-by (which would labelOf raw datetime
// strings into hundreds of singleton buckets). It short-circuits to an empty series so the real
// time-series is only ever assembled upstream.
describe('aggregate — date-kind dimension is never a field group-by (defence-in-depth)', () => {
  it('a kind:"date" dim short-circuits to an empty series, not a per-datetime group-by', () => {
    const rows = [
      issue({ created: '2026-01-01T09:00:00.000Z' }),
      issue({ created: '2026-01-02T11:00:00.000Z' }),
      issue({ created: '2026-01-02T15:00:00.000Z' }),
    ];
    const out = aggregate(rows, { agg: 'count' }, [{ field: 'created', kind: 'date', bucket: 'week' }]);
    expect(out.shape).toBe('series');
    expect(out.data).toEqual([]); // NOT [{label:'2026-01-01T09:00...', value:1}, ...]
  });

  it('the existing field-kind group-by is unchanged (byte-identical control)', () => {
    const out = aggregate([issue({ mod: 'CVI' }), issue({ mod: 'CVI' })], { agg: 'count' }, [{ field: 'mod', kind: 'field' }]);
    expect(out.data).toEqual([{ label: 'CVI', value: 2, band: null }]);
  });
});

// T-042 P1c — 2-dim MATRIX (Path-1 field×field): a single population nested-grouped by two
// field dims into a dense pivot grid. rowOrder/colOrder are ordered + top-N'd per axis by REUSING
// the 1-dim sortAndLimit over each axis's MARGINAL measure; empty cells honour the SAME null-split
// as the 1-dim path (count→0, sum/avg/min/max→null). A date-kind on either axis is Path-2 (NOT
// this slice) and must fall through to a 1-dim series — aggregate never labels series data 'matrix'.
describe('aggregate — 2-dim matrix (Path-1 field×field)', () => {
  const rows = [
    issue({ mod: 'CVI', pri: 'High', sp: 3 }),
    issue({ mod: 'CVI', pri: 'Low', sp: 5 }),
    issue({ mod: 'CVI', pri: 'High', sp: 1 }),
    issue({ mod: 'SG', pri: 'High', sp: 2 }),
  ];
  const dims = [{ field: 'mod', kind: 'field' }, { field: 'pri', kind: 'field' }];
  const cellOf = (out, r, c) => out.data.find((d) => d.row === r && d.col === c);

  it('nested group-by → matrix shape with rowOrder/colOrder and {row,col,value} cells', () => {
    const out = aggregate(rows, { agg: 'count' }, dims);
    expect(out.shape).toBe('matrix');
    expect(out.rowOrder).toEqual(expect.arrayContaining(['CVI', 'SG']));
    expect(out.colOrder).toEqual(expect.arrayContaining(['High', 'Low']));
    expect(cellOf(out, 'CVI', 'High').value).toBe(2);
    expect(cellOf(out, 'CVI', 'Low').value).toBe(1);
    expect(cellOf(out, 'SG', 'High').value).toBe(1);
  });

  it('applies the measure (sum) per cell', () => {
    const out = aggregate(rows, { agg: 'sum', field: 'sp' }, dims);
    expect(cellOf(out, 'CVI', 'High').value).toBe(4); // 3 + 1
    expect(cellOf(out, 'CVI', 'Low').value).toBe(5);
  });

  it('DENSE: materializes EVERY rowOrder×colOrder cell incl. unobserved combos', () => {
    const out = aggregate(rows, { agg: 'count' }, dims);
    expect(out.data).toHaveLength(out.rowOrder.length * out.colOrder.length);
    // SG never appears with Low → still a materialized cell (the pivot blank), count 0.
    expect(cellOf(out, 'SG', 'Low').value).toBe(0);
  });

  it('empty-cell null-honoring MATCHES the 1-dim path (count→real 0, sum→null)', () => {
    const c = aggregate(rows, { agg: 'count' }, dims);
    expect(cellOf(c, 'SG', 'Low').value).toBe(0); // empty population, count → a REAL 0 (kept)
    const s = aggregate(rows, { agg: 'sum', field: 'sp' }, dims);
    expect(cellOf(s, 'SG', 'Low').value).toBeNull(); // empty population, sum → null (never fabricated 0)
  });

  // Axis ordering uses a DISCRIMINATING fixture: marginal-total order is the OPPOSITE of label order,
  // so a test passing under one ordering rule fails under the other (the CVI/High fixture above made
  // value-desc, label-asc and insertion order all identical → non-discriminating). Rows: Zebra=3 > Apple=1
  // but label-asc Apple<Zebra. Cols: Low=3 > High=1 but label-asc High<Low.
  const orderRows = [
    issue({ mod: 'Zebra', pri: 'Low' }),
    issue({ mod: 'Zebra', pri: 'Low' }),
    issue({ mod: 'Zebra', pri: 'High' }),
    issue({ mod: 'Apple', pri: 'Low' }),
  ];

  it('axis order by value = MARGINAL total (rows by row-total, cols by col-total) — NOT label order', () => {
    const out = aggregate(orderRows, { agg: 'count' },
      [{ field: 'mod', kind: 'field', sort: 'value' }, { field: 'pri', kind: 'field', sort: 'value' }]);
    expect(out.rowOrder).toEqual(['Zebra', 'Apple']); // marginal Zebra=3 > Apple=1 (label order would be Apple,Zebra)
    expect(out.colOrder).toEqual(['Low', 'High']); // marginal Low=3 > High=1 (label order would be High,Low)
  });

  it('axis order by label (asc) sorts each axis by label — the OPPOSITE of the marginal order', () => {
    const out = aggregate(orderRows, { agg: 'count' },
      [{ field: 'mod', kind: 'field', sort: 'asc' }, { field: 'pri', kind: 'field', sort: 'asc' }]);
    expect(out.rowOrder).toEqual(['Apple', 'Zebra']); // label-asc inverts the marginal order above
    expect(out.colOrder).toEqual(['High', 'Low']); // label-asc inverts the marginal order above
  });

  it('independent per-axis top-N clips + sets truncated', () => {
    const many = [...rows, issue({ mod: 'ZZ', pri: 'High' })]; // 3 distinct rows now
    const out = aggregate(many, { agg: 'count' },
      [{ field: 'mod', kind: 'field', sort: 'value', limit: 2 }, { field: 'pri', kind: 'field' }]);
    expect(out.rowOrder).toHaveLength(2);
    expect(out.truncated).toBe(true);
  });

  it('total cell-cap clips COLUMNS FIRST then rows + sets truncated', () => {
    const big = [];
    for (let i = 0; i < 40; i += 1) big.push(issue({ mod: `R${i}`, pri: `C${i}` })); // 40×40 = 1600 > 1000 cap
    const out = aggregate(big, { agg: 'count' }, dims);
    expect(out.truncated).toBe(true);
    expect(out.rowOrder.length * out.colOrder.length).toBeLessThanOrEqual(1000);
    // Columns clipped FIRST: maxCols = floor(1000/40) = 25, rows stay whole. This DISCRIMINATES a
    // rows-first regression (which would instead yield rowOrder 25 / colOrder 40).
    expect(out.rowOrder).toHaveLength(40);
    expect(out.colOrder).toHaveLength(25);
    expect(out.data).toHaveLength(out.rowOrder.length * out.colOrder.length);
  });

  it('a date-kind dim on EITHER axis is NOT a matrix — falls through to an honest 1-dim series', () => {
    const fieldThenDate = aggregate(rows, { agg: 'count' },
      [{ field: 'mod', kind: 'field' }, { field: 'created', kind: 'date' }]);
    expect(fieldThenDate.shape).not.toBe('matrix');
    expect(fieldThenDate.shape).toBe('series'); // 1-dim over dims[0]=mod, never matrix-over-series
    // date FIRST short-circuits (owned upstream) to an empty series — still not a matrix.
    const dateThenField = aggregate(rows, { agg: 'count' },
      [{ field: 'created', kind: 'date' }, { field: 'mod', kind: 'field' }]);
    expect(dateThenField.shape).not.toBe('matrix');
  });
});

// bandOf is exported (additive) for the reportservice count path, which bands an approx-count
// value directly (no issues array to feed aggregate(...,[])). Same registry band(), reused.
describe('aggregate — bandOf export (reused by the reportservice count-series path)', () => {
  it('bands a finite value by thresholds/direction', () => {
    expect(bandOf(3, { good: 5, amber: 15, direction: 'lower' })).toBe('good');
    expect(bandOf(10, { good: 5, amber: 15, direction: 'lower' })).toBe('amber');
  });
  it('a null value or absent thresholds → null (no fabricated band)', () => {
    expect(bandOf(null, { good: 5, amber: 15, direction: 'lower' })).toBeNull();
    expect(bandOf(3, null)).toBeNull();
  });
});
