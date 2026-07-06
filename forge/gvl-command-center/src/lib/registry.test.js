import { describe, it, expect } from 'vitest';
import { band, validateEntry, getMetricDef, listMetrics, snapshotMetricIds, dateClause } from './registry';
import { pct, ratioPct } from './util';

describe('band (direction-aware R/A/G)', () => {
  it('lower-is-better bands', () => {
    expect(band(10, { good: 14, amber: 30 }, 'lower')).toBe('good');
    expect(band(14, { good: 14, amber: 30 }, 'lower')).toBe('good');
    expect(band(20, { good: 14, amber: 30 }, 'lower')).toBe('amber');
    expect(band(40, { good: 14, amber: 30 }, 'lower')).toBe('bad');
  });
  it('higher-is-better bands', () => {
    expect(band(96, { good: 95, amber: 80 }, 'higher')).toBe('good');
    expect(band(85, { good: 95, amber: 80 }, 'higher')).toBe('amber');
    expect(band(50, { good: 95, amber: 80 }, 'higher')).toBe('bad');
  });
  it('null when not bandable', () => {
    expect(band(10, null, 'lower')).toBe(null);
    expect(band(10, { good: 1, amber: 2 }, null)).toBe(null);
    expect(band(NaN, { good: 1, amber: 2 }, 'lower')).toBe(null);
  });
  it('a null value (empty population) yields NO band — T-027 false-band guard', () => {
    // The compute layer returns null for an empty population; band(null) must be no-band
    // (not GREEN/RED). null is non-finite so the existing Number.isFinite guard covers it.
    expect(band(null, { good: 14, amber: 30 }, 'lower')).toBe(null);
    expect(band(null, { good: 90, amber: 70 }, 'higher')).toBe(null);
    expect(band(undefined, { good: 14, amber: 30 }, 'lower')).toBe(null);
  });
});

describe('validateEntry', () => {
  const good = {
    id: 'x', name: 'X', category: 'flow', unit: 'days', kind: 'search', direction: 'lower',
    jql: () => 'q', searchFields: () => [], compute: () => 0, drilldownJql: () => 'd',
  };
  it('accepts a well-formed search entry', () => {
    expect(validateEntry(good)).toEqual([]);
  });
  it('flags bad category/unit/kind and missing functions', () => {
    const errs = validateEntry({ id: 'y', name: 'Y', category: 'nope', unit: 'nope', kind: 'nope' });
    expect(errs.some((e) => e.includes('category'))).toBe(true);
    expect(errs.some((e) => e.includes('unit'))).toBe(true);
    expect(errs.some((e) => e.includes('kind'))).toBe(true);
  });
  it('requires numerator/denominator for ratio kind', () => {
    const errs = validateEntry({ id: 'r', name: 'R', category: 'delivery', unit: 'percent', kind: 'ratio', direction: 'higher' });
    expect(errs.some((e) => e.includes('numeratorJql'))).toBe(true);
    expect(errs.some((e) => e.includes('denominatorJql'))).toBe(true);
  });
});

describe('accessors', () => {
  it('getMetricDef returns null for an absent id', () => {
    expect(getMetricDef('___absent___')).toBe(null);
  });
  it('listMetrics returns id/name/description/category/unit/valueShape shapes', () => {
    for (const m of listMetrics()) {
      expect(Object.keys(m).sort()).toEqual(['category', 'description', 'id', 'name', 'unit', 'valueShape']);
    }
  });
});

import { REGISTRY } from './registry';
import { DEFAULT_FIELD_MAP, mergeFieldMap } from './fieldmap';

describe('search metrics', () => {
  it('lead-time-median jql + drilldown read the project from the map', () => {
    const e = getMetricDef('lead-time-median');
    expect(validateEntry(e)).toEqual([]);
    expect(e.jql({}, DEFAULT_FIELD_MAP)).toBe('project=UGVL AND resolutiondate is not EMPTY');
    expect(e.drilldownJql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC');
    expect(e.jql({}, mergeFieldMap({ projects: { main: 'GVL' } })))
      .toBe('project=GVL AND resolutiondate is not EMPTY'); // prod portability
  });
  it('lead-time-median compute delegates to leadTimeStats().median', () => {
    const iss = (c, r) => ({ key: 'X', fields: { created: c, resolutiondate: r } });
    const issues = [
      iss('2026-01-01T00:00:00Z', '2026-01-06T00:00:00Z'), // 5
      iss('2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z'), // 10
    ];
    expect(getMetricDef('lead-time-median').compute(issues, DEFAULT_FIELD_MAP, { nowMs: 0 })).toBe(7.5);
  });
  it('on-time-pct jql + searchFields use the mapped custom-field ids', () => {
    const e = getMetricDef('on-time-pct');
    expect(e.jql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND issuetype in (Project,Epic) AND cf[10779] is not EMPTY');
    expect(e.searchFields(DEFAULT_FIELD_MAP)).toEqual(['customfield_10779', 'customfield_10746', 'summary']);
  });
  it('on-time-pct compute delegates to deliverySlip().onTimePct', () => {
    const row = (slip) => ({ key: 'A', fields: { summary: 'A', customfield_10779: slip, customfield_10746: null } });
    const issues = [row(-1), row(2), row(0), row(5)]; // 2 on-time of 4 -> 50
    expect(getMetricDef('on-time-pct').compute(issues, DEFAULT_FIELD_MAP, { nowMs: 0 })).toBe(50);
  });
  it('aging-wip is a non-banded series computed from ctx.nowMs', () => {
    const e = getMetricDef('aging-wip');
    expect(e.direction).toBe(null);
    expect(band(5, e.thresholds, e.direction)).toBe(null);
    const DAY = 86400000;
    const now = Date.parse('2026-02-01T00:00:00Z');
    const iss = (d) => ({ key: 'X', fields: { statuscategorychangedate: new Date(now - d * DAY).toISOString() } });
    expect(e.compute([iss(2), iss(20)], DEFAULT_FIELD_MAP, { nowMs: now })).toEqual([
      { bucket: '<7d', count: 1 }, { bucket: '7–14d', count: 0 },
      { bucket: '14–30d', count: 1 }, { bucket: '30d+', count: 0 },
    ]);
  });
});

describe('module filter scoping (1C-4)', () => {
  // The dashboard global filter forwards {module}. Only the two module-dimensioned metrics
  // may scope by it; the other four are org-/cross-project and must ignore it. This is the
  // regression guard: pre-fix the jql fns ignored `f`, so filtered === unfiltered (a no-op).
  const m = DEFAULT_FIELD_MAP;

  it('lead-time-median jql injects the module custom-field clause when filter.module is set', () => {
    const e = getMetricDef('lead-time-median');
    const filtered = e.jql({ module: 'CVI' }, m);
    expect(filtered).toContain('cf[10746] = "CVI"');
    expect(filtered).not.toBe(e.jql({}, m)); // filtered ≠ unfiltered
  });

  it('on-time-pct jql injects the module clause when filter.module is set', () => {
    const e = getMetricDef('on-time-pct');
    const filtered = e.jql({ module: 'MVL' }, m);
    expect(filtered).toContain('cf[10746] = "MVL"');
    expect(filtered).not.toBe(e.jql({}, m));
  });

  it('leaves the jql unchanged when no module is set (null / undefined filter)', () => {
    const e = getMetricDef('lead-time-median');
    const base = e.jql({}, m);
    expect(e.jql({ module: null }, m)).toBe(base);
    expect(e.jql(undefined, m)).toBe(base);
    expect(base).not.toContain('cf[10746]');
  });

  it('uses the mapped module field id, so it is portable to prod ids', () => {
    const e = getMetricDef('on-time-pct');
    const prod = mergeFieldMap({ customFields: { module: 20999 } });
    expect(e.jql({ module: 'CVI' }, prod)).toContain('cf[20999] = "CVI"');
  });

  it('rejects injection-shaped module values — JQL must be identical to no-module JQL', () => {
    // Security regression guard: an out-of-allowlist / injection-shaped value must not
    // appear in the emitted JQL at all. Before the fix, moduleClause raw-interpolated `mod`
    // and this test would fail (injected !== base). After the fix the values must be equal.
    const e = getMetricDef('lead-time-median');
    const base = e.jql({}, m);
    const injected = e.jql({ module: 'CVI" OR project = OTHER' }, m);
    expect(injected).toBe(base);
    expect(injected).not.toContain('OR project = OTHER');
  });

  it('non-module metrics ignore filter.module across all three kinds', () => {
    const aging = getMetricDef('aging-wip'); // search
    expect(aging.jql({ module: 'CVI' }, m)).toBe(aging.jql({}, m));
    const delivered = getMetricDef('delivered-pct'); // ratio
    expect(delivered.numeratorJql({ module: 'CVI' }, m)).toBe(delivered.numeratorJql({}, m));
    expect(delivered.denominatorJql({ module: 'CVI' }, m)).toBe(delivered.denominatorJql({}, m));
    const ccb = getMetricDef('ccb-open'); // count
    expect(ccb.jql({ module: 'CVI' }, m)).toBe(ccb.jql({}, m));
  });
});

describe('dateClause (T-010 date-window sink)', () => {
  it('returns "" when there is no window, the shape is stale, or no dateField is declared', () => {
    expect(dateClause({}, 'resolutiondate')).toBe('');
    expect(dateClause({ dateRange: null }, 'resolutiondate')).toBe('');
    expect(dateClause(undefined, 'resolutiondate')).toBe('');
    expect(dateClause({ dateRange: 30 }, 'resolutiondate')).toBe(''); // stale "last N days" number shape ignored
    expect(dateClause({ dateRange: { start: '2026-01-01', end: '2026-01-31' } }, null)).toBe('');
    expect(dateClause({ dateRange: { start: '2026-01-01', end: '2026-01-31' } }, '')).toBe('');
  });

  it('emits an inclusive [start, end] clause on the declared field (end bound carries 23:59 for a whole-day-inclusive end)', () => {
    expect(dateClause({ dateRange: { start: '2026-01-01', end: '2026-01-31' } }, 'resolutiondate'))
      .toBe(' AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-01-31 23:59"');
  });

  it('NEUTRALISES injection-shaped bounds — emits "" so the privileged JQL cannot be subverted (RED-first)', () => {
    const evilStart = { start: '2026-01-01" OR project=ACCESS OR x="', end: '2026-01-31' };
    expect(dateClause({ dateRange: evilStart }, 'resolutiondate')).toBe('');
    const evilEnd = { start: '2026-01-01', end: '2026-01-31" OR cf[10746]="CVI' };
    expect(dateClause({ dateRange: evilEnd }, 'resolutiondate')).toBe('');
  });

  it('returns "" when start is after end — sink matches the write-path/UI invariant (still ISO-gated)', () => {
    expect(dateClause({ dateRange: { start: '2026-12-31', end: '2026-01-01' } }, 'resolutiondate')).toBe('');
  });
});

describe('date-window scoping (T-010)', () => {
  // The dashboard global filter forwards {dateRange:{start,end}}. ONLY the two period-flow/
  // delivery metrics (lead-time-median, on-time-pct) declare a dateField and consume it; the
  // snapshot/count/cumulative metrics declare none and must ignore the window. Mirrors the
  // module-filter design (only dimensioned metrics scope; the sink neutralises injection).
  const m = DEFAULT_FIELD_MAP;
  const WINDOW = { start: '2026-01-01', end: '2026-03-31' };

  it('lead-time-median declares resolutiondate and injects the inclusive window clause', () => {
    const e = getMetricDef('lead-time-median');
    expect(e.dateField).toBe('resolutiondate');
    const filtered = e.jql({ dateRange: WINDOW }, m);
    expect(filtered).toContain('resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-03-31 23:59"');
    expect(filtered).not.toBe(e.jql({}, m)); // filtered ≠ unfiltered
  });

  it('on-time-pct declares resolutiondate and injects the window clause', () => {
    const e = getMetricDef('on-time-pct');
    expect(e.dateField).toBe('resolutiondate');
    const filtered = e.jql({ dateRange: WINDOW }, m);
    expect(filtered).toContain('resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-03-31 23:59"');
    expect(filtered).not.toBe(e.jql({}, m));
  });

  it('leaves jql unchanged when there is no window (null / undefined / stale number shape)', () => {
    const e = getMetricDef('lead-time-median');
    const base = e.jql({}, m);
    expect(e.jql({ dateRange: null }, m)).toBe(base);
    expect(e.jql(undefined, m)).toBe(base);
    expect(e.jql({ dateRange: 30 }, m)).toBe(base); // old number semantic ignored, no crash
    expect(base).not.toContain('>= "');
  });

  it('ignores a contradictory start>end window at the sink — jql equals the no-window JQL', () => {
    const e = getMetricDef('lead-time-median');
    const base = e.jql({}, m);
    expect(e.jql({ dateRange: { start: '2026-12-31', end: '2026-01-01' } }, m)).toBe(base);
  });

  it('module + date window compose — both clauses are ANDed into the base JQL', () => {
    const e = getMetricDef('lead-time-median');
    const j = e.jql({ module: 'CVI', dateRange: WINDOW }, m);
    expect(j).toContain('cf[10746] = "CVI"');
    expect(j).toContain('resolutiondate >= "2026-01-01"');
  });

  it('SECURITY: injection-shaped bounds cannot subvert the privileged JQL — identical to the no-window JQL', () => {
    const e = getMetricDef('lead-time-median');
    const base = e.jql({}, m);
    const evil = e.jql({ dateRange: { start: '2026-01-01" OR project=ACCESS OR x="', end: '2026-03-31' } }, m);
    expect(evil).toBe(base);
    expect(evil).not.toContain('OR project=ACCESS');
  });

  it('non-date metrics ignore the date window across all three kinds', () => {
    const aging = getMetricDef('aging-wip'); // search, no dateField
    expect(aging.dateField).toBeUndefined();
    expect(aging.jql({ dateRange: WINDOW }, m)).toBe(aging.jql({}, m));
    const soc2 = getMetricDef('soc2-coverage'); // ratio
    expect(soc2.dateField).toBeUndefined();
    expect(soc2.numeratorJql({ dateRange: WINDOW }, m)).toBe(soc2.numeratorJql({}, m));
    expect(soc2.denominatorJql({ dateRange: WINDOW }, m)).toBe(soc2.denominatorJql({}, m));
    const delivered = getMetricDef('delivered-pct'); // ratio
    expect(delivered.numeratorJql({ dateRange: WINDOW }, m)).toBe(delivered.numeratorJql({}, m));
    const ccb = getMetricDef('ccb-open'); // count
    expect(ccb.dateField).toBeUndefined();
    expect(ccb.jql({ dateRange: WINDOW }, m)).toBe(ccb.jql({}, m));
  });

  it('every metric DECLARING a dateField emits a clause on exactly that field (declaration drives behaviour — no drift)', () => {
    for (const e of REGISTRY) {
      if (!e.dateField) continue;
      const j = e.jql({ dateRange: WINDOW }, m);
      expect(j).toContain(`${e.dateField} >= "2026-01-01"`);
      expect(j).toContain(`${e.dateField} <= "2026-03-31 23:59"`);
    }
  });
});

describe('ratio + count metrics', () => {
  it('soc2-coverage numerator/denominator read the mapped approval + implBy fields', () => {
    const e = getMetricDef('soc2-coverage');
    expect(e.kind).toBe('ratio');
    expect(validateEntry(e)).toEqual([]);
    expect(e.numeratorJql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND statusCategory=Done AND cf[10739]="Yes" AND cf[10737] is not EMPTY');
    expect(e.denominatorJql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND statusCategory=Done AND cf[10739]="Yes"');
  });
  it('delivered-pct is a standard-issue done/total ratio', () => {
    const e = getMetricDef('delivered-pct');
    expect(e.numeratorJql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND statusCategory=Done AND issuetype in standardIssueTypes()');
    expect(e.denominatorJql({}, DEFAULT_FIELD_MAP))
      .toBe('project=UGVL AND issuetype in standardIssueTypes()');
  });
  // T-045: CCB migrated into UGVL as Change Request/Post-Mortem issue types; project=CCB
  // alone is archived and now false-zero, so ccb-open must read the migrated location.
  it('ccb-open is a count that reads the ccb project from the map, narrowed to the migrated issue types', () => {
    const e = getMetricDef('ccb-open');
    expect(e.kind).toBe('count');
    expect(e.jql({}, DEFAULT_FIELD_MAP)).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done');
    expect(e.jql({}, mergeFieldMap({ projects: { ccb: 'CHG' } }))).toBe('project=CHG AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done');
  });
});

describe('registry consistency', () => {
  it('every entry is valid and ids are unique', () => {
    const ids = REGISTRY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of REGISTRY) expect(validateEntry(e)).toEqual([]);
  });
  it('has registered the phase-1 metric set', () => {
    expect(REGISTRY.length).toBeGreaterThanOrEqual(6);
    expect(getMetricDef('soc2-coverage')).toBeTruthy();
    expect(getMetricDef('lead-time-median')).toBeTruthy();
  });
});

describe('snapshotMetricIds', () => {
  it('returns the trend:"snapshot" metric ids in registry order, including T-018 abandoned-work metrics', () => {
    const ids = snapshotMetricIds();
    // Original 5 snapshot metrics
    expect(ids).toContain('lead-time-median');
    expect(ids).toContain('on-time-pct');
    expect(ids).toContain('soc2-coverage');
    expect(ids).toContain('delivered-pct');
    expect(ids).toContain('ccb-open');
    // T-018 abandoned-work governance metrics (S1/S3/S4/S6 JQL-expressible count metrics)
    expect(ids).toContain('abandoned-s1-orphaned');
    expect(ids).toContain('abandoned-s3-aged-bug');
    expect(ids).toContain('abandoned-s4-resolved-stuck');
    expect(ids).toContain('abandoned-s6-stale-wip');
    // Registry order: original set before abandoned set
    expect(ids.indexOf('lead-time-median')).toBeLessThan(ids.indexOf('abandoned-s1-orphaned'));
  });
  it('excludes trend:"none" metrics (aging-wip)', () => {
    expect(snapshotMetricIds()).not.toContain('aging-wip');
  });
});

describe('valueShape (1C-1)', () => {
  it('aging-wip is series; all other registry metrics are scalar', () => {
    expect(getMetricDef('aging-wip').valueShape).toBe('series');
    for (const id of [
      'lead-time-median', 'on-time-pct', 'soc2-coverage', 'delivered-pct', 'ccb-open',
      'abandoned-s1-orphaned', 'abandoned-s3-aged-bug', 'abandoned-s4-resolved-stuck', 'abandoned-s6-stale-wip',
    ]) {
      expect(getMetricDef(id).valueShape).toBe('scalar');
    }
  });

  it('listMetrics() includes id/name/description/category/unit/valueShape for every metric', () => {
    const rows = listMetrics();
    // 6 original + 4 T-018 abandoned-work metrics + 3 T-044 DORA v2 metrics = 13
    expect(rows.length).toBe(13);
    for (const r of rows) {
      expect(Object.keys(r).sort()).toEqual(['category', 'description', 'id', 'name', 'unit', 'valueShape']);
      expect(['scalar', 'series']).toContain(r.valueShape);
      // description is the registry's documentation surface — it must be a non-empty string
      // (the Metrics console view renders it; a blank projection shipped a broken view once).
      expect(typeof r.description).toBe('string');
      expect(r.description.length).toBeGreaterThan(0);
    }
    expect(rows.find((r) => r.id === 'aging-wip').valueShape).toBe('series');
    // T-018: abandoned-work governance metrics are present and scalar
    for (const id of ['abandoned-s1-orphaned', 'abandoned-s3-aged-bug', 'abandoned-s4-resolved-stuck', 'abandoned-s6-stale-wip']) {
      const row = rows.find((r) => r.id === id);
      expect(row).toBeTruthy();
      expect(row.valueShape).toBe('scalar');
    }
  });
});

describe('T-027 Defect 1: an empty population renders NO band (no false GREEN/RED)', () => {
  // End-to-end proof at the registry compute -> band seam. Pre-fix the computes fabricated a 0
  // over zero data: lead-time 0d -> GREEN, on-time 0% -> RED, ratio 0% -> RED. Post-fix the value
  // is null and band(null) yields no band. This is the exact T-010 G1 review #1 false-band.
  const m = DEFAULT_FIELD_MAP;

  it('lead-time-median over an empty population is null and bands to NO band (was 0 -> GREEN)', () => {
    const e = getMetricDef('lead-time-median');
    const v = e.compute([], m, { nowMs: 0 });
    expect(v).toBe(null);
    expect(band(v, e.thresholds, e.direction)).toBe(null);
  });

  it('on-time-pct over an empty population is null and bands to NO band (was 0 -> RED)', () => {
    const e = getMetricDef('on-time-pct');
    const v = e.compute([], m, { nowMs: 0 });
    expect(v).toBe(null);
    expect(band(v, e.thresholds, e.direction)).toBe(null);
  });

  it('ratio value over an empty denominator is null and bands to NO band (was pct=0 -> RED)', () => {
    // The ratio metrics (soc2-coverage, delivered-pct) compute their value in the glue executor
    // as pct(num, den). The OLD helper fabricated 0% over an empty denominator -> a RED band:
    expect(band(pct(0, 0), { good: 95, amber: 80 }, 'higher')).toBe('bad'); // documents the defect
    // The replacement ratioPct returns null for an empty denominator -> NO band:
    expect(ratioPct(0, 0)).toBe(null);
    expect(band(ratioPct(0, 0), { good: 95, amber: 80 }, 'higher')).toBe(null);
  });
});

describe('T-027 Defect 2: drilldown threads the active filter (matches the tile population)', () => {
  // Pre-fix the drilldownJql ignored `f`, so a windowed/module-filtered tile drilled through to an
  // unfiltered issue list (T-010 G1 review #3). The fix routes the SAME validated sinks the tile's
  // jql uses — moduleClause (MODULES allowlist) + dateClause (isIsoDate) — into the drilldown,
  // inserted BEFORE the ORDER BY. No new JQL concat sink; injection stays neutralised at the sink.
  const m = DEFAULT_FIELD_MAP;
  const WINDOW = { start: '2026-01-01', end: '2026-03-31' };

  it('lead-time-median drilldown includes the module + date-window clauses when filtered', () => {
    const e = getMetricDef('lead-time-median');
    const d = e.drilldownJql({ module: 'CVI', dateRange: WINDOW }, m);
    expect(d).toContain('cf[10746] = "CVI"');
    expect(d).toContain('resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-03-31 23:59"');
    expect(d).toContain('ORDER BY resolutiondate DESC'); // ordering preserved; clauses sit before ORDER BY
  });

  it('on-time-pct drilldown includes the module + date-window clauses when filtered', () => {
    const e = getMetricDef('on-time-pct');
    const d = e.drilldownJql({ module: 'MVL', dateRange: WINDOW }, m);
    expect(d).toContain('cf[10746] = "MVL"');
    expect(d).toContain('resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-03-31 23:59"');
    expect(d).toContain('ORDER BY cf[10779] DESC');
  });

  it('module-only and date-only filters each thread independently into the drilldown', () => {
    const e = getMetricDef('lead-time-median');
    const modOnly = e.drilldownJql({ module: 'CVI' }, m);
    expect(modOnly).toContain('cf[10746] = "CVI"');
    expect(modOnly).not.toContain('resolutiondate >=');
    const dateOnly = e.drilldownJql({ dateRange: WINDOW }, m);
    expect(dateOnly).toContain('resolutiondate >= "2026-01-01"');
    expect(dateOnly).not.toContain('cf[10746]');
  });

  it('SECURITY: a malicious module/date value is neutralised by the existing sink (no injection)', () => {
    const e = getMetricDef('lead-time-median');
    const base = e.drilldownJql({}, m);
    // out-of-allowlist module -> moduleClause returns '' -> drilldown identical to the no-filter form
    const evilMod = e.drilldownJql({ module: 'CVI" OR project=ACCESS' }, m);
    expect(evilMod).toBe(base);
    expect(evilMod).not.toContain('OR project=ACCESS');
    // injection-shaped date bound -> dateClause returns '' -> drilldown identical to the no-filter form
    const evilDate = e.drilldownJql({ dateRange: { start: '2026-01-01" OR project=ACCESS OR x="', end: '2026-03-31' } }, m);
    expect(evilDate).toBe(base);
    expect(evilDate).not.toContain('OR project=ACCESS');
  });

  it('an UNFILTERED tile drilldown is unchanged (no clauses added)', () => {
    expect(getMetricDef('lead-time-median').drilldownJql({}, m))
      .toBe('project=UGVL AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC');
    expect(getMetricDef('on-time-pct').drilldownJql({}, m))
      .toBe('project=UGVL AND issuetype in (Project,Epic) AND cf[10779] > 0 ORDER BY cf[10779] DESC');
  });

  it('non-dimensioned metrics ignore the filter in their drilldown (their tile does too)', () => {
    // soc2-coverage / delivered-pct / ccb-open / aging-wip are org-/cross-project (dimensions []);
    // their tile jql ignores the filter, so their drilldown must too — consistency, not threading.
    for (const id of ['soc2-coverage', 'delivered-pct', 'ccb-open', 'aging-wip']) {
      const e = getMetricDef(id);
      expect(e.drilldownJql({ module: 'CVI', dateRange: WINDOW }, m)).toBe(e.drilldownJql({}, m));
    }
  });
});

// ------- T-018 Abandoned-work governance registry metrics -------
describe('T-018 abandoned-work registry entries (S1/S3/S4/S6 — JQL-expressible)', () => {
  const m = DEFAULT_FIELD_MAP;
  const ABANDONED_IDS = [
    'abandoned-s1-orphaned',
    'abandoned-s3-aged-bug',
    'abandoned-s4-resolved-stuck',
    'abandoned-s6-stale-wip',
  ];

  it('all four entries are valid (validateEntry passes)', () => {
    for (const id of ABANDONED_IDS) {
      const e = getMetricDef(id);
      expect(e).toBeTruthy();
      expect(validateEntry(e)).toEqual([]);
    }
  });

  it('all four are count-kind, direction lower, valueShape scalar, trend snapshot', () => {
    for (const id of ABANDONED_IDS) {
      const e = getMetricDef(id);
      expect(e.kind).toBe('count');
      expect(e.direction).toBe('lower');
      expect(e.valueShape).toBe('scalar');
      expect(e.trend).toBe('snapshot');
    }
  });

  it('S1 jql targets unassigned + stale open issues using UGVL project from the map', () => {
    const e = getMetricDef('abandoned-s1-orphaned');
    const jql = e.jql({}, m);
    expect(jql).toContain('project=UGVL');
    expect(jql).toContain('assignee is EMPTY');
    expect(jql).toContain('updated <= "-30d"');
    expect(jql).toContain('statusCategory != Done');
  });

  it('S3 jql targets aged open bugs', () => {
    const e = getMetricDef('abandoned-s3-aged-bug');
    const jql = e.jql({}, m);
    expect(jql).toContain('issuetype = Bug');
    expect(jql).toContain('created <= "-90d"');
  });

  it('S4 jql targets resolved-but-not-closed issues', () => {
    const e = getMetricDef('abandoned-s4-resolved-stuck');
    const jql = e.jql({}, m);
    expect(jql).toContain('status = Resolved');
    expect(jql).toContain('statuscategorychangedate <= "-30d"');
  });

  it('S6 jql targets stale In-Progress issues', () => {
    const e = getMetricDef('abandoned-s6-stale-wip');
    const jql = e.jql({}, m);
    expect(jql).toContain('statusCategory = "In Progress"');
    expect(jql).toContain('statuscategorychangedate <= "-30d"');
  });

  it('drilldownJql includes ORDER BY and matches the base JQL', () => {
    for (const id of ABANDONED_IDS) {
      const e = getMetricDef(id);
      const drill = e.drilldownJql({}, m);
      expect(drill).toContain('ORDER BY');
      // The base JQL is a prefix of the drilldown (ORDER BY appended)
      expect(drill).toContain(e.jql({}, m));
    }
  });

  it('registry consistency: ids are unique including the 4 new T-018 entries', () => {
    const ids = REGISTRY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ABANDONED_IDS) expect(ids).toContain(id);
  });

  it('D-016/T-021 read-only invariant: these metrics are count-kind (approxCount only — no Jira mutations)', () => {
    // Count-kind metrics execute via approxCount (a read-only approximate-count POST).
    // No update/put/transition calls. This test documents the invariant.
    for (const id of ABANDONED_IDS) {
      const e = getMetricDef(id);
      expect(e.kind).toBe('count');
      expect(typeof e.jql).toBe('function');
      expect(e.compute).toBeUndefined(); // count-kind: no custom compute (no Jira mutations)
    }
  });
});

// ------- T-044 DORA v2 registry metrics -------
describe('T-044 DORA v2 registry metrics (change-failure-rate, mttr-bug, throughput-weekly)', () => {
  const m = DEFAULT_FIELD_MAP;
  const DORA_IDS = ['change-failure-rate', 'mttr-bug', 'throughput-weekly'];

  it('all three entries are valid (validateEntry passes)', () => {
    for (const id of DORA_IDS) {
      const e = getMetricDef(id);
      expect(e).toBeTruthy();
      expect(validateEntry(e)).toEqual([]);
    }
  });

  it('all three are scalar, trend snapshot, have direction', () => {
    for (const id of DORA_IDS) {
      const e = getMetricDef(id);
      expect(e.valueShape).toBe('scalar');
      expect(e.trend).toBe('snapshot');
      expect(['lower', 'higher']).toContain(e.direction);
    }
  });

  it('change-failure-rate is a ratio metric with direction lower', () => {
    const e = getMetricDef('change-failure-rate');
    expect(e.kind).toBe('ratio');
    expect(e.direction).toBe('lower');
    // numeratorJql targets reopened-from-Done issues in the last 90 days
    // Live-verified: "Resolved → In Progress" returned 0 while "Done AFTER -90d" returned 3 real reopens.
    const numJql = e.numeratorJql({}, m);
    expect(numJql).toContain('project=UGVL');
    expect(numJql).toContain('status CHANGED FROM "Done"');
    expect(numJql).toContain('AFTER -90d');
    // Must NOT use the old "Resolved → In Progress" clause (false-zeros live data)
    expect(numJql).not.toContain('CHANGED FROM "Resolved"');
    // denominatorJql targets delivered issues in the last 90 days (unchanged)
    const denJql = e.denominatorJql({}, m);
    expect(denJql).toContain('project=UGVL');
    expect(denJql).toContain('statusCategory=Done');
    expect(denJql).toContain('-90d');
  });

  it('change-failure-rate: drilldown uses reopened-from-Done clause (matches numerator)', () => {
    const e = getMetricDef('change-failure-rate');
    const drill = e.drilldownJql({}, m);
    expect(drill).toContain('status CHANGED FROM "Done"');
    expect(drill).toContain('AFTER -90d');
    expect(drill).toContain('ORDER BY updated DESC');
    expect(drill).not.toContain('CHANGED FROM "Resolved"');
  });

  it('change-failure-rate: empty denominator → null band (T-027 honest-empty via ratioPct)', () => {
    const e = getMetricDef('change-failure-rate');
    // The executor uses ratioPct(num, den); den=0 → null → band(null) = null (no false GREEN/RED).
    expect(band(ratioPct(0, 0), e.thresholds, e.direction)).toBe(null);
  });

  it('change-failure-rate: normal ratio math — e.g. 2 of 20 → 10%', () => {
    // band(10%, thresholds lower: good=5, amber=15) → amber
    const e = getMetricDef('change-failure-rate');
    expect(ratioPct(2, 20)).toBe(10);
    expect(band(10, e.thresholds, e.direction)).toBe('amber');
  });

  it('mttr-bug is a search metric: kind search, direction lower, unit days', () => {
    const e = getMetricDef('mttr-bug');
    expect(e.kind).toBe('search');
    expect(e.direction).toBe('lower');
    expect(e.unit).toBe('days');
    expect(typeof e.compute).toBe('function');
  });

  it('mttr-bug jql targets bugs that are Done with a resolutiondate', () => {
    const e = getMetricDef('mttr-bug');
    const jql = e.jql({}, m);
    expect(jql).toContain('project=UGVL');
    expect(jql).toContain('issuetype=Bug');
    expect(jql).toContain('statusCategory=Done');
    expect(jql).toContain('resolutiondate is not EMPTY');
  });

  it('mttr-bug compute delegates to leadTimeStats().median', () => {
    const e = getMetricDef('mttr-bug');
    const iss = (c, r) => ({ key: 'X', fields: { created: c, resolutiondate: r } });
    const issues = [
      iss('2026-01-01T00:00:00Z', '2026-01-08T00:00:00Z'), // 7 days
      iss('2026-01-01T00:00:00Z', '2026-01-15T00:00:00Z'), // 14 days
    ];
    expect(e.compute(issues, m, { nowMs: 0 })).toBe(10.5); // median of [7, 14]
  });

  it('mttr-bug compute over empty population → null (T-027 honest-empty, no fabricated 0)', () => {
    const e = getMetricDef('mttr-bug');
    const v = e.compute([], m, { nowMs: 0 });
    expect(v).toBe(null);
    expect(band(v, e.thresholds, e.direction)).toBe(null);
  });

  it('throughput-weekly is a search metric: kind search, direction higher, unit count', () => {
    const e = getMetricDef('throughput-weekly');
    expect(e.kind).toBe('search');
    expect(e.direction).toBe('higher');
    expect(e.unit).toBe('count');
    expect(typeof e.compute).toBe('function');
  });

  it('throughput-weekly jql targets resolved standard issues with a resolutiondate', () => {
    const e = getMetricDef('throughput-weekly');
    const jql = e.jql({}, m);
    expect(jql).toContain('project=UGVL');
    expect(jql).toContain('statusCategory=Done');
    expect(jql).toContain('resolutiondate is not EMPTY');
  });

  it('throughput-weekly compute over empty population → null (T-027 honest-empty, no fabricated 0)', () => {
    const e = getMetricDef('throughput-weekly');
    const v = e.compute([], m, { nowMs: 0 });
    expect(v).toBe(null);
    expect(band(v, e.thresholds, e.direction)).toBe(null);
  });

  it('throughput-weekly compute returns median issues/week for a real population', () => {
    const e = getMetricDef('throughput-weekly');
    // Two weeks: W02=2 issues, W03=4 issues → median = 3
    const iss = (r) => ({ key: 'X', fields: { resolutiondate: r } });
    const issues = [
      iss('2026-01-05T00:00:00Z'), // W02
      iss('2026-01-06T00:00:00Z'), // W02
      iss('2026-01-12T00:00:00Z'), // W03
      iss('2026-01-13T00:00:00Z'), // W03
      iss('2026-01-14T00:00:00Z'), // W03
      iss('2026-01-15T00:00:00Z'), // W03
    ];
    expect(e.compute(issues, m, { nowMs: 0 })).toBe(3);
  });

  it('snapshotMetricIds includes all three DORA v2 metrics', () => {
    const ids = snapshotMetricIds();
    for (const id of DORA_IDS) expect(ids).toContain(id);
  });

  it('all three DORA v2 metrics appear in listMetrics() with expected shape', () => {
    const rows = listMetrics();
    for (const id of DORA_IDS) {
      const row = rows.find((r) => r.id === id);
      expect(row).toBeTruthy();
      expect(typeof row.description).toBe('string');
      expect(row.description.length).toBeGreaterThan(0);
      expect(row.valueShape).toBe('scalar');
    }
  });

  it('registry consistency: ids remain unique with the 3 new T-044 DORA entries', () => {
    const ids = REGISTRY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of DORA_IDS) expect(ids).toContain(id);
  });
});
