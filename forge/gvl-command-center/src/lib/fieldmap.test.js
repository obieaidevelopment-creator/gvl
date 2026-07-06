import { describe, it, expect } from 'vitest';
import { DEFAULT_FIELD_MAP, mergeFieldMap, validateFieldMap, customfieldKey, cfJql, collectCustomFields, reconcileProbe } from './fieldmap';

describe('DEFAULT_FIELD_MAP', () => {
  it('carries the sandbox custom-field ids, issue types, modules and projects', () => {
    expect(DEFAULT_FIELD_MAP.customFields).toMatchObject({
      module: 10746, sp: 10023, implBy: 10737, reqAppr: 10739, humanVal: 10738,
      slip: 10779, target: 10121, baseline: 10740, ccbTrd: 10699,
      changeTier: 10845, secImpact: 10846,
      // T-053: rollup/forecast fields (migrated from the laptop cron — design spec §3B).
      sizing: 10614, expectedSp: 10615, rollupActual: 10616, rollupCompleted: 10617,
      tshirtProgress: 10618, actualProgress: 10619, remainingWeeks: 10620,
      requiredRunRate: 10621, deliveryRisk: 10622, startDate: 10015,
    });
    expect(DEFAULT_FIELD_MAP.issueTypes).toEqual({ techTask: 10046, qaTask: 10202 });
    expect(DEFAULT_FIELD_MAP.modules).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
    // T-045: CCB project archived post-migration; migrated Change Request/Post-Mortem
    // issues now live in UGVL, so the 'ccb' project-map slot points at UGVL too (queries.js
    // narrows to the migrated subset via an issuetype clause, not via this project key).
    expect(DEFAULT_FIELD_MAP.projects).toEqual({ main: 'UGVL', ccb: 'UGVL' });
  });
});

describe('mergeFieldMap', () => {
  it('returns a deep copy of the defaults for empty/no overrides', () => {
    const m = mergeFieldMap();
    expect(m).toEqual(DEFAULT_FIELD_MAP);
    expect(m).not.toBe(DEFAULT_FIELD_MAP);
    expect(m.customFields).not.toBe(DEFAULT_FIELD_MAP.customFields);
  });
  it('overrides a single custom-field id without dropping the rest', () => {
    const m = mergeFieldMap({ customFields: { slip: 20001 } });
    expect(m.customFields.slip).toBe(20001);
    expect(m.customFields.module).toBe(10746);
  });
  it('replaces modules wholesale when a non-empty array is given', () => {
    expect(mergeFieldMap({ modules: ['AAA', 'BBB'] }).modules).toEqual(['AAA', 'BBB']);
  });
  it('ignores an empty modules array (keeps defaults)', () => {
    expect(mergeFieldMap({ modules: [] }).modules).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });
  it('overrides one project key and keeps the other', () => {
    const m = mergeFieldMap({ projects: { main: 'GVL' } });
    expect(m.projects).toEqual({ main: 'GVL', ccb: 'UGVL' });
  });
  it('does not mutate the defaults', () => {
    mergeFieldMap({ customFields: { slip: 99999 }, modules: ['X'] });
    expect(DEFAULT_FIELD_MAP.customFields.slip).toBe(10779);
    expect(DEFAULT_FIELD_MAP.modules).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });
});

describe('validateFieldMap', () => {
  it('accepts the default map', () => {
    expect(validateFieldMap(DEFAULT_FIELD_MAP)).toEqual({ ok: true, errors: [] });
  });
  it('rejects a non-positive custom-field id', () => {
    const r = validateFieldMap(mergeFieldMap({ customFields: { slip: 0 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('customFields.slip must be a positive integer');
  });
  it('rejects a non-integer issue-type id', () => {
    const r = validateFieldMap(mergeFieldMap({ issueTypes: { techTask: 1.5 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('issueTypes.techTask must be a positive integer');
  });
  it('rejects an empty modules list', () => {
    const r = validateFieldMap({ ...DEFAULT_FIELD_MAP, modules: [] });
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('modules must be a non-empty array');
  });
  it('rejects a blank module entry', () => {
    const r = validateFieldMap({ ...DEFAULT_FIELD_MAP, modules: ['CVI', '  '] });
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('modules must contain only non-empty strings');
  });
  it('rejects a blank project key', () => {
    const r = validateFieldMap({ ...DEFAULT_FIELD_MAP, projects: { main: '', ccb: 'UGVL' } });
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('projects.main must be a non-empty string');
  });
  it('reports every missing section for an empty object', () => {
    const r = validateFieldMap({});
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(expect.arrayContaining([
      'customFields is missing',
      'issueTypes is missing',
      'modules must be a non-empty array',
      'projects is missing',
    ]));
  });
});

describe('field key helpers', () => {
  it('builds customfield_ and cf[] references', () => {
    expect(customfieldKey(10779)).toBe('customfield_10779');
    expect(cfJql(10779)).toBe('cf[10779]');
  });
  it('collects every custom field as a probe target', () => {
    const c = collectCustomFields(DEFAULT_FIELD_MAP);
    expect(c).toContainEqual({ name: 'slip', id: 10779, key: 'customfield_10779' });
    expect(c).toHaveLength(Object.keys(DEFAULT_FIELD_MAP.customFields).length);
  });
});

describe('reconcileProbe', () => {
  it('splits present vs missing against the existing field keys', () => {
    const existing = Object.values(DEFAULT_FIELD_MAP.customFields)
      .filter((id) => id !== 10699) // pretend CCB TRD is absent in this instance
      .map((id) => `customfield_${id}`);
    const r = reconcileProbe(DEFAULT_FIELD_MAP, existing);
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual([{ name: 'ccbTrd', id: 10699, key: 'customfield_10699', exists: false }]);
    expect(r.present.map((p) => p.name)).toContain('slip');
  });
  it('ok when every mapped field exists', () => {
    const existing = Object.values(DEFAULT_FIELD_MAP.customFields).map((id) => `customfield_${id}`);
    const r = reconcileProbe(DEFAULT_FIELD_MAP, existing);
    expect(r.ok).toBe(true);
    expect(r.missing).toEqual([]);
  });
  it('treats a missing/undefined field list as all-missing', () => {
    const r = reconcileProbe(DEFAULT_FIELD_MAP, undefined);
    expect(r.ok).toBe(false);
    expect(r.present).toEqual([]);
    expect(r.missing).toHaveLength(Object.keys(DEFAULT_FIELD_MAP.customFields).length);
  });
});
