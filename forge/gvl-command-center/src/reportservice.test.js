import {
  describe, it, expect, vi, beforeEach,
} from 'vitest';

// T-042 P1 Stage 1 — runReport(reportDef) + listFields(). runReport ORCHESTRATES the deployed
// foundation (GATE-CRITICAL #1): resolveScope + buildScopedJql (REAL, pure) and the asUser
// primitives searchJqlAsUser / userFetchFilter (REUSED from metricservice — mocked here as the
// injected I/O boundary). aggregate is REAL. So this suite exercises the genuine scope/sink
// composition while controlling the asUser fetch.

// asUser + asApp @forge spies. runReport must reach @forge ONLY through the (mocked) asUser
// primitives → asApp is NEVER called for issue values. listFields fetches field METADATA asApp.
vi.mock('@forge/api', () => {
  const asAppRequestJira = vi.fn();
  const asUserRequestJira = vi.fn();
  return {
    default: {
      asApp: () => ({ requestJira: asAppRequestJira }),
      asUser: () => ({ requestJira: asUserRequestJira }),
    },
    route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
    __asApp: asAppRequestJira,
    __asUser: asUserRequestJira,
  };
});

// The asUser fetch-then-reduce primitives are REUSED verbatim from metricservice — mock them
// as the injected I/O boundary so we can drive returns + assert the explicit CAP.
const searchJqlAsUser = vi.hoisted(() => vi.fn());
const userFetchFilter = vi.hoisted(() => vi.fn());
const approxCountAsUser = vi.hoisted(() => vi.fn()); // T-042 P1b — date-bucket count path
vi.mock('./metricservice', () => ({ searchJqlAsUser, userFetchFilter, approxCountAsUser }));

// eslint-disable-next-line import/first
import { runReport, listFields } from './reportservice';
// eslint-disable-next-line import/first
import { __asApp } from '@forge/api';

const issue = (fields) => ({ fields });

beforeEach(() => {
  searchJqlAsUser.mockReset();
  userFetchFilter.mockReset();
  approxCountAsUser.mockReset();
  __asApp.mockReset();
  searchJqlAsUser.mockResolvedValue([]);
  approxCountAsUser.mockResolvedValue(1);
  userFetchFilter.mockResolvedValue({ ok: true, json: { jql: 'project=FILTERED' } });
});

describe('runReport — source resolution through the reused scope sink', () => {
  it('source:jql → composed JQL wraps the scope JQL in parens (buildScopedJql)', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=UGVL' }, measure: { agg: 'count' }, dimensions: [] });
    expect(searchJqlAsUser).toHaveBeenCalledTimes(1);
    expect(searchJqlAsUser.mock.calls[0][0]).toContain('(project=UGVL)');
  });

  it('source:filter → resolves via userFetchFilter (asUser) then searches the filter JQL', async () => {
    userFetchFilter.mockResolvedValue({ ok: true, json: { jql: 'project=FOO ORDER BY updated DESC' } });
    await runReport({ source: { type: 'filter', filterId: '42' }, measure: { agg: 'count' }, dimensions: [] });
    expect(userFetchFilter).toHaveBeenCalledWith('42');
    const jql = searchJqlAsUser.mock.calls[0][0];
    expect(jql).toContain('(project=FOO)');
    expect(jql).not.toContain('ORDER BY'); // stripped by the reused sink
  });

  it('source:project → shortcut "project = <key>" composed through the sink', async () => {
    await runReport({ source: { type: 'project', projectKey: 'CVI' }, measure: { agg: 'count' }, dimensions: [] });
    expect(searchJqlAsUser.mock.calls[0][0]).toContain('(project = CVI)');
  });

  it('source:project with an unsafe key → fail-closed scope, no search fired', async () => {
    const res = await runReport({ source: { type: 'project', projectKey: 'C VI"; DROP' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.ok).toBe(true);
    expect(res.meta.error).toBe('scope');
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });
});

describe('runReport — asUser ONLY, cap-honest (never asApp for issue values)', () => {
  it('always passes its OWN cap (5000) explicitly to searchJqlAsUser — never inherits the 2000 default', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(searchJqlAsUser).toHaveBeenCalledWith(expect.any(String), expect.any(Array), 5000);
  });

  it('issue VALUES are fetched only through the asUser primitive — asApp is NEVER called', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(__asApp).not.toHaveBeenCalled();
  });

  it('a result that HITS the cap surfaces meta.truncated:true (cap honesty)', async () => {
    searchJqlAsUser.mockResolvedValue(new Array(5000).fill(issue({})));
    const res = await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.meta.truncated).toBe(true);
    expect(res.meta.count).toBe(5000);
  });

  it('a genuine short result is NOT truncated', async () => {
    searchJqlAsUser.mockResolvedValue([issue({}), issue({})]);
    const res = await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.meta.truncated).toBe(false);
  });
});

describe('runReport — fail-closed (no leak, no crash, no fabricated value)', () => {
  it('scope-resolve failure (empty JQL) → {ok:true, value null, meta.error:scope}, no search', async () => {
    const res = await runReport({ source: { type: 'jql', jql: '' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.ok).toBe(true);
    expect(res.shape).toBe('scalar');
    expect(res.data.value).toBeNull();
    expect(res.meta.error).toBe('scope');
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });

  it('a bad filter fetch → fail-closed scope (no data, no crash)', async () => {
    userFetchFilter.mockResolvedValue({ ok: false, json: null });
    const res = await runReport({ source: { type: 'filter', filterId: '999' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.meta.error).toBe('scope');
    expect(res.data.value).toBeNull();
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });

  it('unknown / missing source → fail-closed scope', async () => {
    const res = await runReport({ source: { type: 'nonsense' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.meta.error).toBe('scope');
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });

  it('a FAILED search read (searchJqlAsUser → null) → null value + meta.error:no_data (NOT a fabricated 0)', async () => {
    searchJqlAsUser.mockResolvedValue(null);
    const res = await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.ok).toBe(true);
    expect(res.data.value).toBeNull();
    expect(res.meta.error).toBe('no_data');
  });

  it('series shape fail-closed → empty [] data', async () => {
    const res = await runReport({ source: { type: 'jql', jql: '' }, measure: { agg: 'count' }, dimensions: [{ field: 'mod', kind: 'field' }] });
    expect(res.shape).toBe('series');
    expect(res.data).toEqual([]);
    expect(res.meta.error).toBe('scope');
  });
});

describe('runReport — injection parity (every path sink-guarded)', () => {
  it('evil source.jql is parens-CONTAINED (mirrors the deployed metricservice guard)', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=EVIL OR 1=1' }, measure: { agg: 'count' }, dimensions: [] });
    expect(searchJqlAsUser.mock.calls[0][0]).toContain('(project=EVIL OR 1=1)');
  });

  it('an evil filters[] value NEVER reaches the JQL → composed JQL byte-identical to no-filters base', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    const base = searchJqlAsUser.mock.calls[0][0];
    searchJqlAsUser.mockClear();
    await runReport({
      source: { type: 'jql', jql: 'project=X' },
      measure: { agg: 'count' },
      dimensions: [],
      filters: [{ field: 'status', op: '=', value: 'Done" OR 1=1' }],
    });
    const withEvilFilter = searchJqlAsUser.mock.calls[0][0];
    expect(withEvilFilter).toBe(base); // filters[] is Phase B — not interpolated in the spine
    expect(withEvilFilter).not.toContain('1=1');
  });
});

describe('runReport — scalar + series end-to-end (aggregate wired), null-honoring', () => {
  it('scalar count over the fetched issues → data.value + meta.count', async () => {
    searchJqlAsUser.mockResolvedValue([issue({}), issue({}), issue({})]);
    const res = await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.shape).toBe('scalar');
    expect(res.data.value).toBe(3);
    expect(res.meta.count).toBe(3);
  });

  it('a scalar count fetches a NON-EMPTY minimal field set (never fields:[] — matches every deployed search)', async () => {
    await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    const fields = searchJqlAsUser.mock.calls[0][1];
    expect(Array.isArray(fields)).toBe(true);
    expect(fields.length).toBeGreaterThan(0);
  });

  it('a REAL empty result [] → count 0 (a real zero, NOT no_data)', async () => {
    searchJqlAsUser.mockResolvedValue([]);
    const res = await runReport({ source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' }, dimensions: [] });
    expect(res.data.value).toBe(0);
    expect(res.meta.error).toBeUndefined();
  });

  it('series group-by → series shape; fetches the measure + dimension fields', async () => {
    searchJqlAsUser.mockResolvedValue([issue({ mod: 'CVI', sp: 3 }), issue({ mod: 'CVI', sp: 5 }), issue({ mod: 'SG', sp: 2 })]);
    const res = await runReport({
      source: { type: 'jql', jql: 'project=X' },
      measure: { agg: 'sum', field: 'sp' },
      dimensions: [{ field: 'mod', kind: 'field' }],
    });
    expect(res.shape).toBe('series');
    const byLabel = Object.fromEntries(res.data.map((p) => [p.label, p.value]));
    expect(byLabel).toEqual({ CVI: 8, SG: 2 });
    const fields = searchJqlAsUser.mock.calls[0][1];
    expect(fields).toContain('sp');
    expect(fields).toContain('mod');
  });

  it('threads thresholds through to the band + echoes viz/target in the envelope', async () => {
    searchJqlAsUser.mockResolvedValue([issue({}), issue({}), issue({})]);
    const res = await runReport({
      source: { type: 'jql', jql: 'project=X' },
      measure: { agg: 'count' },
      dimensions: [],
      thresholds: { good: 5, amber: 15, direction: 'lower' },
      viz: { type: 'kpi' },
      target: 0,
    });
    expect(res.data.band).toBe('good'); // 3 <= 5
    expect(res.viz).toEqual({ type: 'kpi' });
    expect(res.target).toBe(0);
    expect(res.thresholds).toEqual({ good: 5, amber: 15, direction: 'lower' });
  });
});

// ── T-042 P1c — 2-dim MATRIX (Path-1 field×field): pivot / stacked-bar ────────────────────────
// Two field-kind dims route through the SAME single-fetch + aggregate path as scalar/series (NOT
// the per-bucket time loop). shapeOf returns 'matrix' IFF exactly ≥2 spine dims AND every dim is
// kind:'field'. Any time-involving 2-dim combo falls through to 'series' — the shape LABEL must
// never disagree with the data (the BLOCKING Path-2 guard). rowOrder/colOrder ride the envelope.
describe('runReport — 2-dim matrix (field×field, single fetch)', () => {
  const matrixRd = () => ({
    source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' },
    dimensions: [{ field: 'mod', kind: 'field' }, { field: 'pri', kind: 'field' }], viz: { type: 'pivot' },
  });

  it('two field dims → matrix envelope (rowOrder/colOrder + {row,col,value} cells) via a SINGLE fetch', async () => {
    searchJqlAsUser.mockResolvedValue([
      issue({ mod: 'CVI', pri: 'High' }), issue({ mod: 'CVI', pri: 'Low' }), issue({ mod: 'SG', pri: 'High' }),
    ]);
    const res = await runReport(matrixRd());
    expect(res.shape).toBe('matrix');
    expect(searchJqlAsUser).toHaveBeenCalledTimes(1); // single fetch — NOT a per-bucket loop
    expect(approxCountAsUser).not.toHaveBeenCalled();
    expect(res.rowOrder).toEqual(expect.arrayContaining(['CVI', 'SG']));
    expect(res.colOrder).toEqual(expect.arrayContaining(['High', 'Low']));
    const cell = (r, c) => res.data.find((d) => d.row === r && d.col === c).value;
    expect(cell('CVI', 'High')).toBe(1);
    expect(cell('SG', 'Low')).toBe(0); // dense blank → real 0 (count)
  });

  it('requiredFields fetches BOTH dimension fields', async () => {
    await runReport(matrixRd());
    const fields = searchJqlAsUser.mock.calls[0][1];
    expect(fields).toContain('mod');
    expect(fields).toContain('pri');
  });

  it('a grid that CLIPS at the cell cap surfaces meta.truncated:true end-to-end', async () => {
    const big = [];
    for (let i = 0; i < 40; i += 1) big.push(issue({ mod: `R${i}`, pri: `C${i}` })); // 40×40 = 1600 cells
    searchJqlAsUser.mockResolvedValue(big);
    const res = await runReport(matrixRd());
    expect(res.shape).toBe('matrix');
    expect(res.meta.truncated).toBe(true); // aggregate.truncated → meta.truncated (the banner signal)
  });

  it('fail-closed matrix: empty JQL → a COHERENT matrix envelope (data is [], NOT scalar-shaped)', async () => {
    const res = await runReport({
      source: { type: 'jql', jql: '' }, measure: { agg: 'count' },
      dimensions: [{ field: 'mod', kind: 'field' }, { field: 'pri', kind: 'field' }],
    });
    expect(res.shape).toBe('matrix');
    expect(Array.isArray(res.data)).toBe(true); // never { value:null } under a matrix label
    expect(res.data).toEqual([]);
    expect(res.rowOrder).toEqual([]);
    expect(res.colOrder).toEqual([]);
    expect(res.meta.error).toBe('scope');
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });

  // ── THE PATH-2 TRAP TEST (discriminating test for the slice) ──────────────────────────────
  it('[field, time] (EITHER order) is NOT a matrix — never a matrix label over series data', async () => {
    searchJqlAsUser.mockResolvedValue([issue({ mod: 'CVI' }), issue({ mod: 'SG' })]);
    const fieldThenTime = await runReport({
      source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' },
      dimensions: [{ field: 'mod', kind: 'field' }, { field: 'created', kind: 'date', bucket: 'week', windows: 10 }],
    });
    expect(fieldThenTime.shape).not.toBe('matrix');
    expect(fieldThenTime.rowOrder).toBeUndefined();
    expect(fieldThenTime.data.every((d) => d.row === undefined && d.col === undefined)).toBe(true);

    approxCountAsUser.mockResolvedValue(1);
    const timeThenField = await runReport({
      source: { type: 'jql', jql: 'project=X' }, measure: { agg: 'count' },
      dimensions: [{ field: 'created', kind: 'date', bucket: 'week', windows: 10 }, { field: 'mod', kind: 'field' }],
    });
    expect(timeThenField.shape).not.toBe('matrix');
    expect(timeThenField.rowOrder).toBeUndefined();
  });
});

describe('listFields — field catalog (asApp metadata) with a live scope-probe', () => {
  it('maps GET /field to [{id,name,type,aggregatable}] — numeric fields are aggregatable', async () => {
    __asApp.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ([
        { id: 'customfield_sp', name: 'Story Points', schema: { type: 'number' } },
        { id: 'summary', name: 'Summary', schema: { type: 'string' } },
      ]),
    });
    const res = await listFields();
    expect(res.ok).toBe(true);
    expect(res.fields).toEqual([
      { id: 'customfield_sp', name: 'Story Points', type: 'number', aggregatable: true },
      { id: 'summary', name: 'Summary', type: 'string', aggregatable: false },
    ]);
  });

  it('scope-probe: a 403 → {ok:false, error:field_catalog_scope} (deferred scope, never a crash)', async () => {
    __asApp.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    const res = await listFields();
    expect(res).toEqual({ ok: false, error: 'field_catalog_scope' });
  });

  it('any non-2xx → the same deferred-scope envelope', async () => {
    __asApp.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    expect(await listFields()).toEqual({ ok: false, error: 'field_catalog_scope' });
  });

  it('a thrown fetch (no scope / no context) fails closed to the same envelope', async () => {
    __asApp.mockRejectedValue(new Error('no context'));
    expect(await listFields()).toEqual({ ok: false, error: 'field_catalog_scope' });
  });
});

// ── T-042 P1b — date-bucket (time-kind) dimension: line-over-TIME ─────────────────────────────
// A dimensions[0] of { kind:'date', field, bucket, windows|range } routes to the NEW date branch:
// one windowed asUser search/approx-count PER bucket (bucketing in JQL, never in-JS over a capped
// population), assembled into an ordered {label,value,band} series. Reuses the deployed spine —
// buildScopedJql's dateWindow sink, searchJqlAsUser/approxCountAsUser (asUser, fail-closed).
describe('runReport — date-bucket time-series (count path, rolling last-N)', () => {
  const dateRd = (dim, measure = { agg: 'count' }) => ({
    source: { type: 'jql', jql: 'project=UGVL' }, measure, dimensions: [dim], viz: { type: 'line' },
  });

  it('rolling N=10 week dim → exactly 10 ordered points labelled W1..W10 (one approx-count per bucket)', async () => {
    const res = await runReport(dateRd({ field: 'created', kind: 'date', bucket: 'week', windows: 10 }));
    expect(res.shape).toBe('series');
    expect(res.data.map((p) => p.label)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10']);
    // Count path uses approxCountAsUser ONCE per bucket — never the heavier searchJqlAsUser fetch.
    expect(approxCountAsUser).toHaveBeenCalledTimes(10);
    expect(searchJqlAsUser).not.toHaveBeenCalled();
    expect(res.meta.count).toBe(10); // 10 buckets × 1
    expect(res.meta.truncated).toBe(false);
  });

  it('each bucket JQL threads the date field + bounds through buildScopedJql (scope parens + dateClause)', async () => {
    await runReport(dateRd({ field: 'created', kind: 'date', bucket: 'week', windows: 10 }));
    const jql = approxCountAsUser.mock.calls[0][0];
    expect(jql).toContain('(project=UGVL)');           // scope base, parens-contained
    expect(jql).toContain('created >= "');             // dateClause windows on the dim.field
    expect(jql).toContain('created <= "');
  });

  it('issue VALUES never touch asApp on the date path', async () => {
    await runReport(dateRd({ field: 'created', kind: 'date', bucket: 'week', windows: 10 }));
    expect(__asApp).not.toHaveBeenCalled();
  });

  it('null-honoring: a 0 bucket is KEPT as a real 0, a null (failed) bucket is a gap, meta.count sums finite only', async () => {
    // 3 week windows over an absolute range; drive per-bucket counts: 0 (real), null (failed), 4.
    approxCountAsUser.mockReset();
    approxCountAsUser.mockResolvedValueOnce(0);
    approxCountAsUser.mockResolvedValueOnce(null);
    approxCountAsUser.mockResolvedValueOnce(4);
    const res = await runReport(dateRd({
      field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-21' },
    }));
    expect(res.data.map((p) => p.value)).toEqual([0, null, 4]); // 0 kept (NOT a gap), null = gap
    expect(res.meta.count).toBe(4); // only the finite buckets sum; the null is not coerced to 0
  });

  it('rolling month N=6 → EXACTLY 6 calendar-month buckets (anchored — no off-by-one leading partial)', async () => {
    const res = await runReport(dateRd({ field: 'created', kind: 'date', bucket: 'month', windows: 6 }));
    expect(res.data).toHaveLength(6);
    expect(approxCountAsUser).toHaveBeenCalledTimes(6);
  });

  it('absolute range (month) → calendar-month buckets Jan/Feb/Mar', async () => {
    const res = await runReport(dateRd({
      field: 'resolutiondate', kind: 'date', bucket: 'month', range: { start: '2026-01-01', end: '2026-03-31' },
    }));
    expect(res.data.map((p) => p.label)).toEqual(['Jan', 'Feb', 'Mar']);
    expect(approxCountAsUser).toHaveBeenCalledTimes(3);
  });

  it('ALL buckets null (every windowed read failed) → honest no_data empty series', async () => {
    approxCountAsUser.mockReset();
    approxCountAsUser.mockResolvedValue(null);
    const res = await runReport(dateRd({
      field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-14' },
    }));
    expect(res.shape).toBe('series');
    expect(res.data).toEqual([]);
    expect(res.meta.error).toBe('no_data');
  });

  it('count-path buckets are banded via the reused registry band()', async () => {
    approxCountAsUser.mockReset();
    approxCountAsUser.mockResolvedValueOnce(3).mockResolvedValueOnce(10);
    const res = await runReport({
      ...dateRd({ field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-14' } }),
      thresholds: { good: 5, amber: 15, direction: 'lower' },
    });
    const bands = res.data.map((p) => p.band);
    expect(bands).toEqual(['good', 'amber']); // 3<=5 good; 10 in (5,15] amber
  });
});

describe('runReport — date-bucket time-series (measure path: fetch + per-bucket reduce, cap-honest)', () => {
  it('sum path: a bucket that HITS the cap → null point + meta.truncated (truncation CONFINED to the bucket)', async () => {
    searchJqlAsUser.mockReset();
    searchJqlAsUser.mockResolvedValueOnce(new Array(5000).fill(issue({})));   // bucket W1 truncated
    searchJqlAsUser.mockResolvedValueOnce([issue({ sp: 3 }), issue({ sp: 5 })]); // bucket W2 real
    const res = await runReport({
      source: { type: 'jql', jql: 'project=UGVL' }, viz: { type: 'line' },
      measure: { agg: 'sum', field: 'sp' },
      dimensions: [{ field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-14' } }],
    });
    expect(res.data[0].value).toBeNull();  // capped bucket → null, NOT a partial-and-wrong sum
    expect(res.data[1].value).toBe(8);
    expect(res.meta.truncated).toBe(true);
  });

  it('measure path fetches the MEASURE field only — the date field is windowed in JQL, never fetched', async () => {
    searchJqlAsUser.mockReset();
    searchJqlAsUser.mockResolvedValue([issue({ sp: 2 })]);
    await runReport({
      source: { type: 'jql', jql: 'project=UGVL' }, viz: { type: 'line' },
      measure: { agg: 'sum', field: 'sp' },
      dimensions: [{ field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-07' } }],
    });
    const fields = searchJqlAsUser.mock.calls[0][1];
    expect(fields).toContain('sp');
    expect(fields).not.toContain('created'); // bucketing is in JQL, not a JS field read
  });
});

describe('runReport — date-bucket injection guard (dim.field is the only reportDef→JQL exposure)', () => {
  it('a bad date field id (spaces/operators) → fail-closed no_data with NO search fired', async () => {
    const res = await runReport({
      source: { type: 'jql', jql: 'project=UGVL' }, measure: { agg: 'count' }, viz: { type: 'line' },
      dimensions: [{ field: 'created OR x', kind: 'date', bucket: 'week', windows: 10 }],
    });
    expect(res.shape).toBe('series');
    expect(res.data).toEqual([]);
    expect(res.meta.error).toBe('no_data');
    // The guard fires BEFORE any search — neither the count nor the fetch primitive is called.
    expect(approxCountAsUser).not.toHaveBeenCalled();
    expect(searchJqlAsUser).not.toHaveBeenCalled();
  });

  it('a real Jira field id (created / resolutiondate / customfield_10012) passes the guard', async () => {
    for (const field of ['created', 'resolutiondate', 'customfield_10012']) {
      approxCountAsUser.mockClear();
      const res = await runReport({
        source: { type: 'jql', jql: 'project=UGVL' }, measure: { agg: 'count' }, viz: { type: 'line' },
        dimensions: [{ field, kind: 'date', bucket: 'week', range: { start: '2026-01-01', end: '2026-01-07' } }],
      });
      expect(res.shape).toBe('series');
      expect(approxCountAsUser).toHaveBeenCalled();
    }
  });

  it('an empty window list (bad range) → fail-closed no_data, no search fired', async () => {
    const res = await runReport({
      source: { type: 'jql', jql: 'project=UGVL' }, measure: { agg: 'count' }, viz: { type: 'line' },
      dimensions: [{ field: 'created', kind: 'date', bucket: 'week', range: { start: '2026-02-01', end: '2026-01-01' } }],
    });
    expect(res.data).toEqual([]);
    expect(res.meta.error).toBe('no_data');
    expect(approxCountAsUser).not.toHaveBeenCalled();
  });
});
