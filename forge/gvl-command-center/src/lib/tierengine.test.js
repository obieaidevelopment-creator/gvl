import { describe, it, expect } from 'vitest';
import { DEFAULT_FLOW_CONFIG } from './flowconfig';
import {
  TIER,
  isMajorSemver,
  resolveComplexity,
  hasSecurityTrigger,
  computeTier,
  reconcileTier,
  planTier,
} from './tierengine';

const policy = DEFAULT_FLOW_CONFIG.tierPolicy;
// Minimal "nothing known" input.
const base = { securityImpact: [], labels: [], fixVersions: [], storyPoints: null, complexity: null };
const inp = (over) => ({ ...base, ...over });

describe('isMajorSemver', () => {
  it('is true for X.0.0 with X>=1', () => {
    expect(isMajorSemver('2.0.0')).toBe(true);
    expect(isMajorSemver('1.0.0')).toBe(true);
  });
  it('extracts the semver from a labelled version name', () => {
    expect(isMajorSemver('Release 3.0.0')).toBe(true);
    expect(isMajorSemver('v4.0.0')).toBe(true);
  });
  it('is false for minor/patch releases', () => {
    expect(isMajorSemver('2.3.1')).toBe(false);
    expect(isMajorSemver('1.2.0')).toBe(false);
    expect(isMajorSemver('0.0.0')).toBe(false);
  });
  it('is false for non-semver / empty', () => {
    expect(isMajorSemver('')).toBe(false);
    expect(isMajorSemver(null)).toBe(false);
    expect(isMajorSemver('next')).toBe(false);
  });
});

describe('hasSecurityTrigger', () => {
  it('is true for any non-None selection', () => {
    expect(hasSecurityTrigger(['Auth/AuthZ'])).toBe(true);
    expect(hasSecurityTrigger(['None', 'Cryptography'])).toBe(true);
  });
  it('is false for empty / None-only', () => {
    expect(hasSecurityTrigger([])).toBe(false);
    expect(hasSecurityTrigger(['None'])).toBe(false);
    expect(hasSecurityTrigger(null)).toBe(false);
  });
});

describe('resolveComplexity', () => {
  it('honors an explicit low/high', () => {
    expect(resolveComplexity(inp({ complexity: 'high' }), policy)).toBe('high');
    expect(resolveComplexity(inp({ complexity: 'low' }), policy)).toBe('low');
  });
  it('proxies low from story points <= lowMax', () => {
    expect(resolveComplexity(inp({ storyPoints: 3 }), policy)).toBe('low');
    expect(resolveComplexity(inp({ storyPoints: 1 }), policy)).toBe('low');
  });
  it('does NOT promote large story points to high (proxy establishes low only)', () => {
    expect(resolveComplexity(inp({ storyPoints: 8 }), policy)).toBe(null);
  });
  it('is null when nothing is known', () => {
    expect(resolveComplexity(inp({}), policy)).toBe(null);
  });
});

describe('computeTier — derivation (top-down, first match wins)', () => {
  it('HIGH: any non-None security impact, even with low complexity', () => {
    const r = computeTier(inp({ securityImpact: ['Auth/AuthZ'], complexity: 'low', storyPoints: 1 }), policy);
    expect(r).toEqual({ tier: TIER.HIGH, requiresApproval: 'Yes' });
  });
  it('HIGH: hotfix label', () => {
    expect(computeTier(inp({ labels: ['hotfix'], storyPoints: 1 }), policy).tier).toBe(TIER.HIGH);
  });
  it('HIGH: emergency label', () => {
    expect(computeTier(inp({ labels: ['emergency'] }), policy).tier).toBe(TIER.HIGH);
  });
  it('HIGH: major-semver fix version', () => {
    expect(computeTier(inp({ fixVersions: ['2.0.0'] }), policy).tier).toBe(TIER.HIGH);
  });
  it('HIGH: any one of several fix versions is major', () => {
    expect(computeTier(inp({ fixVersions: ['1.2.3', '3.0.0'] }), policy).tier).toBe(TIER.HIGH);
  });
  it('HIGH: explicit high complexity', () => {
    expect(computeTier(inp({ complexity: 'high' }), policy).tier).toBe(TIER.HIGH);
  });
  it('STANDARD: explicit low complexity + no trigger', () => {
    expect(computeTier(inp({ complexity: 'low' }), policy)).toEqual({ tier: TIER.STANDARD, requiresApproval: 'No' });
  });
  it('STANDARD: story-point proxy low + no trigger', () => {
    expect(computeTier(inp({ storyPoints: 2 }), policy).tier).toBe(TIER.STANDARD);
  });
  it('STANDARD: None-only security impact is not a trigger', () => {
    expect(computeTier(inp({ securityImpact: ['None'], complexity: 'low' }), policy).tier).toBe(TIER.STANDARD);
  });
  it('NORMAL: not provably low (story points above lowMax)', () => {
    expect(computeTier(inp({ storyPoints: 8 }), policy)).toEqual({ tier: TIER.NORMAL, requiresApproval: 'Yes' });
  });
  it('NORMAL fail-safe: nothing known ⇒ gated', () => {
    expect(computeTier(inp({}), policy)).toEqual({ tier: TIER.NORMAL, requiresApproval: 'Yes' });
  });
  it('NORMAL fail-safe: undefined input object ⇒ gated', () => {
    expect(computeTier(undefined, policy)).toEqual({ tier: TIER.NORMAL, requiresApproval: 'Yes' });
  });
  it('respects policy: majorSemver disabled ⇒ no high from version', () => {
    const p = { ...policy, highSignals: { ...policy.highSignals, majorSemver: false } };
    expect(computeTier(inp({ fixVersions: ['2.0.0'], complexity: 'low' }), p).tier).toBe(TIER.STANDARD);
  });
  it('respects policy: a label not in the high list is no trigger', () => {
    expect(computeTier(inp({ labels: ['cleanup'], complexity: 'low' }), policy).tier).toBe(TIER.STANDARD);
  });
  it('security trigger beats low complexity (top-down order)', () => {
    expect(computeTier(inp({ securityImpact: ['New PII/sensitive data'], complexity: 'low' }), policy).tier).toBe(TIER.HIGH);
  });
  it('security arm is non-tunable: any non-None value triggers High even if absent from securityImpactOptions (H2)', () => {
    // The gate hardcodes `!== None`; it is NOT driven by the config option list.
    const narrowed = { ...policy, securityImpactOptions: ['None'] };
    expect(computeTier(inp({ securityImpact: ['Some unlisted impact'], complexity: 'low', storyPoints: 1 }), narrowed).tier).toBe(TIER.HIGH);
  });
});

describe('reconcileTier — escalate-only anti-gaming (§1)', () => {
  it('empty current ⇒ set to derived', () => {
    expect(reconcileTier('', TIER.NORMAL, {})).toEqual({ effectiveTier: TIER.NORMAL, action: 'set' });
    expect(reconcileTier(null, TIER.HIGH, {})).toEqual({ effectiveTier: TIER.HIGH, action: 'set' });
  });
  it('unknown current value ⇒ set to derived (fail-safe)', () => {
    expect(reconcileTier('Whatever', TIER.NORMAL, {})).toEqual({ effectiveTier: TIER.NORMAL, action: 'set' });
  });
  it('current equals derived ⇒ noop', () => {
    expect(reconcileTier(TIER.HIGH, TIER.HIGH, {})).toEqual({ effectiveTier: TIER.HIGH, action: 'noop' });
  });
  it('human escalated UP ⇒ honored', () => {
    expect(reconcileTier(TIER.HIGH, TIER.NORMAL, {})).toEqual({ effectiveTier: TIER.HIGH, action: 'honor' });
    expect(reconcileTier(TIER.NORMAL, TIER.STANDARD, {})).toEqual({ effectiveTier: TIER.NORMAL, action: 'honor' });
  });
  it('downgraded BELOW derived by a non-approver ⇒ reverted to derived', () => {
    expect(reconcileTier(TIER.STANDARD, TIER.NORMAL, { isApprover: false })).toEqual({ effectiveTier: TIER.NORMAL, action: 'revert' });
    expect(reconcileTier(TIER.NORMAL, TIER.HIGH, {})).toEqual({ effectiveTier: TIER.HIGH, action: 'revert' });
  });
  it('downgraded below derived by an approver ⇒ allowed (audited)', () => {
    expect(reconcileTier(TIER.STANDARD, TIER.NORMAL, { isApprover: true })).toEqual({ effectiveTier: TIER.STANDARD, action: 'downgrade' });
  });
});

describe('planTier — combined derive + reconcile + write decision', () => {
  it('empty issue ⇒ set derived, stamp both fields', () => {
    const p = planTier(inp({ storyPoints: 2 }), policy, { currentTier: '', currentRequiresApproval: null });
    expect(p).toMatchObject({ derivedTier: TIER.STANDARD, effectiveTier: TIER.STANDARD, requiresApproval: 'No', action: 'set', write: true, audit: null });
  });
  it('already correct ⇒ no write', () => {
    const p = planTier(inp({ storyPoints: 2 }), policy, { currentTier: TIER.STANDARD, currentRequiresApproval: 'No' });
    expect(p.write).toBe(false);
    expect(p.action).toBe('noop');
  });
  it('honored escalation still corrects a stale Requires Approval', () => {
    // human bumped to High but Requires Approval still says No -> keep High, fix the gate
    const p = planTier(inp({ storyPoints: 2 }), policy, { currentTier: TIER.HIGH, currentRequiresApproval: 'No' });
    expect(p).toMatchObject({ effectiveTier: TIER.HIGH, requiresApproval: 'Yes', action: 'honor', write: true });
    expect(p.audit).toBe(null);
  });
  it('non-approver downgrade ⇒ reverts + emits an audit note', () => {
    const p = planTier(inp({ storyPoints: 8 }), policy, { currentTier: TIER.STANDARD, currentRequiresApproval: 'No', isApprover: false });
    expect(p).toMatchObject({ derivedTier: TIER.NORMAL, effectiveTier: TIER.NORMAL, requiresApproval: 'Yes', action: 'revert', write: true });
    expect(typeof p.audit).toBe('string');
    expect(p.audit).toMatch(/Normal/);
  });
  it('approver downgrade ⇒ honored + audit note, gate opens', () => {
    const p = planTier(inp({ storyPoints: 8 }), policy, { currentTier: TIER.STANDARD, currentRequiresApproval: 'Yes', isApprover: true });
    expect(p).toMatchObject({ effectiveTier: TIER.STANDARD, requiresApproval: 'No', action: 'downgrade', write: true });
    expect(typeof p.audit).toBe('string');
  });
  it('fail-safe: empty issue with nothing known ⇒ Normal/gated, write true', () => {
    const p = planTier(inp({}), policy, { currentTier: '', currentRequiresApproval: null });
    expect(p).toMatchObject({ effectiveTier: TIER.NORMAL, requiresApproval: 'Yes', action: 'set', write: true });
  });
});
