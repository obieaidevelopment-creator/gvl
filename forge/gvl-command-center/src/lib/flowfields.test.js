import { describe, it, expect } from 'vitest';
import { buildEngineInput, buildStampBody, FLOW_FIELD_IDS, MALFORMED_SECURITY_IMPACT } from './flowfields';
import { computeTier, hasSecurityTrigger } from './tierengine';
import { DEFAULT_FLOW_CONFIG } from './flowconfig';

const ids = { changeTier: 10845, secImpact: 10846, reqAppr: 10739, sp: 10023 };

describe('FLOW_FIELD_IDS defaults', () => {
  it('carries the spec field ids (Change Tier 10845, Security/Data Impact 10846, Requires Approval 10739, Story Points 10023)', () => {
    expect(FLOW_FIELD_IDS).toEqual({ changeTier: 10845, secImpact: 10846, reqAppr: 10739, sp: 10023 });
  });
});

describe('buildEngineInput', () => {
  it('normalizes a fully-populated issue', () => {
    const jiraFields = {
      customfield_10846: [{ value: 'Auth/AuthZ' }, { value: 'None' }],
      customfield_10023: 5,
      customfield_10845: { value: 'Normal' },
      customfield_10739: { value: 'Yes' },
      labels: ['hotfix', 'team-a'],
      fixVersions: [{ name: '2.0.0' }, { name: '2.1.0' }],
    };
    const r = buildEngineInput(jiraFields, ids);
    expect(r.input).toEqual({
      securityImpact: ['Auth/AuthZ', 'None'],
      labels: ['hotfix', 'team-a'],
      fixVersions: ['2.0.0', '2.1.0'],
      storyPoints: 5,
      complexity: null,
    });
    expect(r.currentTier).toBe('Normal');
    expect(r.currentRequiresApproval).toBe('Yes');
  });

  it('defaults everything for an empty issue (fail-safe friendly)', () => {
    const r = buildEngineInput({}, ids);
    expect(r.input).toEqual({ securityImpact: [], labels: [], fixVersions: [], storyPoints: null, complexity: null });
    expect(r.currentTier).toBe('');
    expect(r.currentRequiresApproval).toBe(null);
  });

  it('coerces a non-numeric story-point value to null', () => {
    expect(buildEngineInput({ customfield_10023: 'n/a' }, ids).input.storyPoints).toBe(null);
  });

  it('treats an unset (null) Security/Data Impact as no trigger (legitimate empty)', () => {
    expect(buildEngineInput({ customfield_10846: null }, ids).input.securityImpact).toEqual([]);
  });

  it('fails TOWARD gated for a malformed (non-array) Security/Data Impact value (H4)', () => {
    // A string / object / number where an option array was expected must NOT read as
    // "no trigger" (which []  would). It is treated as impact-present ⇒ High ⇒ gated.
    for (const bad of ['oops', { value: 'x' }, 7, true]) {
      const r = buildEngineInput({ customfield_10846: bad, customfield_10023: 1 }, ids);
      expect(r.input.securityImpact).toEqual([MALFORMED_SECURITY_IMPACT]);
      expect(hasSecurityTrigger(r.input.securityImpact)).toBe(true);
      // and the engine actually gates it (low SP would otherwise be Standard)
      expect(computeTier(r.input, DEFAULT_FLOW_CONFIG.tierPolicy)).toEqual({ tier: 'High', requiresApproval: 'Yes' });
    }
  });

  it('tolerates a null fields object', () => {
    const r = buildEngineInput(null, ids);
    expect(r.input.securityImpact).toEqual([]);
    expect(r.currentTier).toBe('');
  });
});

describe('buildStampBody', () => {
  it('builds a PUT body stamping Change Tier + Requires Approval when a write is needed', () => {
    const plan = { write: true, effectiveTier: 'High', requiresApproval: 'Yes' };
    expect(buildStampBody(plan, ids)).toEqual({
      fields: { customfield_10845: { value: 'High' }, customfield_10739: { value: 'Yes' } },
    });
  });
  it('returns null when no write is needed', () => {
    expect(buildStampBody({ write: false, effectiveTier: 'Standard', requiresApproval: 'No' }, ids)).toBe(null);
  });
});
