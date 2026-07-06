import { describe, it, expect } from 'vitest';
import { classifyAccessTagging } from './accesssweep';

const RESTRICTED = 'Project Restricted';

describe('classifyAccessTagging', () => {
  it('flags a coverage gap when the security level is missing', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-1', projectId: 'CVI', securityLevelName: null, accessGroup: null }],
      ['ugvl-access-CVI']);
    expect(r.coverageGaps.map((g) => g.key)).toEqual(['UGVL-1']);
    expect(r.drift).toEqual([]);
    expect(r.missingGroups).toEqual([]);
  });

  it('flags a coverage gap when the access group is missing but level is set', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-2', projectId: 'CVI', securityLevelName: RESTRICTED, accessGroup: null }],
      ['ugvl-access-CVI']);
    expect(r.coverageGaps.map((g) => g.key)).toEqual(['UGVL-2']);
  });

  it('flags drift when the access group does not match the projectID', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-3', projectId: 'CVI', securityLevelName: RESTRICTED, accessGroup: 'ugvl-access-MVL' }],
      ['ugvl-access-CVI', 'ugvl-access-MVL']);
    expect(r.coverageGaps).toEqual([]);
    expect(r.drift.map((d) => d.key)).toEqual(['UGVL-3']);
  });

  it('reports a missing group for an in-use projectID with no group yet', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-4', projectId: 'XYZ', securityLevelName: null, accessGroup: null }],
      ['ugvl-access-CVI']);
    expect(r.missingGroups).toEqual(['ugvl-access-XYZ']);
    expect(r.coverageGaps.map((g) => g.key)).toEqual(['UGVL-4']);
  });

  it('ignores issues with no projectID (fail-open)', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-5', projectId: null, securityLevelName: null, accessGroup: null }], []);
    expect(r).toEqual({ coverageGaps: [], drift: [], missingGroups: [] });
  });

  it('passes a correctly-tagged issue with nothing flagged', () => {
    const r = classifyAccessTagging(
      [{ key: 'UGVL-6', projectId: 'CVI', securityLevelName: RESTRICTED, accessGroup: 'ugvl-access-CVI' }],
      ['ugvl-access-CVI']);
    expect(r).toEqual({ coverageGaps: [], drift: [], missingGroups: [] });
  });
});
