import { describe, it, expect } from 'vitest';
import {
  DEFAULT_FLOW_CONFIG,
  SECURITY_IMPACT_OPTIONS,
  MAX_COMPLEXITY_LOWMAX,
  mergeFlowConfig,
  validateFlowConfig,
} from './flowconfig';

describe('DEFAULT_FLOW_CONFIG', () => {
  it('carries the §4 control-plane contract sections', () => {
    expect(DEFAULT_FLOW_CONFIG.tierPolicy).toBeTruthy();
    expect(DEFAULT_FLOW_CONFIG.sla).toMatchObject({ approvalHours: 24, blockedDays: 3 });
    expect(DEFAULT_FLOW_CONFIG.aging).toMatchObject({ nudgeDays: 14, staleDays: 180 });
    expect(DEFAULT_FLOW_CONFIG.wip).toEqual({ 'In Progress': 0, 'In Test': 0 });
  });
  it('BUILT DISABLED: master enabled flag defaults to false (§5 fail-safe)', () => {
    expect(DEFAULT_FLOW_CONFIG.enabled).toBe(false);
  });
  it('defaults sla.escalateTo to the unset sentinel (null = no escalation target)', () => {
    expect(DEFAULT_FLOW_CONFIG.sla.escalateTo).toBeNull();
  });
  it('defaults the complexity proxy to Story Points / lowMax 3', () => {
    expect(DEFAULT_FLOW_CONFIG.tierPolicy.complexity).toEqual({ proxyField: 'Story Points', lowMax: 3 });
  });
  it('lists the SOP §5.5.1 security-impact options verbatim, ending in None', () => {
    expect(DEFAULT_FLOW_CONFIG.tierPolicy.securityImpactOptions).toEqual(SECURITY_IMPACT_OPTIONS);
    expect(SECURITY_IMPACT_OPTIONS).toContain('Auth/AuthZ');
    expect(SECURITY_IMPACT_OPTIONS).toContain('New PII/sensitive data');
    expect(SECURITY_IMPACT_OPTIONS[SECURITY_IMPACT_OPTIONS.length - 1]).toBe('None');
  });
  it('defaults the high signals (major semver + hotfix/emergency labels)', () => {
    expect(DEFAULT_FLOW_CONFIG.tierPolicy.highSignals).toEqual({
      majorSemver: true, labels: ['hotfix', 'emergency'],
    });
  });
  it('defaults the fast-path preconditions all on', () => {
    expect(DEFAULT_FLOW_CONFIG.tierPolicy.fastPath).toEqual({
      requireSonarGreen: true, requireBuildGreen: true, requirePRReview: true,
    });
  });
});

describe('mergeFlowConfig', () => {
  it('returns a deep copy of the defaults for empty/no overrides', () => {
    const m = mergeFlowConfig();
    expect(m).toEqual(DEFAULT_FLOW_CONFIG);
    expect(m).not.toBe(DEFAULT_FLOW_CONFIG);
    expect(m.sla).not.toBe(DEFAULT_FLOW_CONFIG.sla);
    expect(m.tierPolicy).not.toBe(DEFAULT_FLOW_CONFIG.tierPolicy);
  });
  it('overrides a single sla key without dropping the rest', () => {
    const m = mergeFlowConfig({ sla: { approvalHours: 8 } });
    expect(m.sla.approvalHours).toBe(8);
    expect(m.sla.blockedDays).toBe(3);
  });
  it('overrides aging thresholds', () => {
    const m = mergeFlowConfig({ aging: { nudgeDays: 7, staleDays: 90 } });
    expect(m.aging).toEqual({ nudgeDays: 7, staleDays: 90 });
  });
  it('replaces wip wholesale (a new status map)', () => {
    const m = mergeFlowConfig({ wip: { 'In Progress': 3, Review: 2 } });
    expect(m.wip).toEqual({ 'In Progress': 3, Review: 2 });
  });
  it('merges tierPolicy.complexity per-key', () => {
    const m = mergeFlowConfig({ tierPolicy: { complexity: { lowMax: 5 } } });
    expect(m.tierPolicy.complexity).toEqual({ proxyField: 'Story Points', lowMax: 5 });
  });
  it('does not mutate the defaults', () => {
    mergeFlowConfig({ sla: { approvalHours: 1 }, wip: { X: 9 } });
    expect(DEFAULT_FLOW_CONFIG.sla.approvalHours).toBe(24);
    expect(DEFAULT_FLOW_CONFIG.wip).toEqual({ 'In Progress': 0, 'In Test': 0 });
  });
  it('fail-safe: a persisted override that omits `enabled` stays disabled (real deploy case)', () => {
    // A config saved before the kill-switch existed (or any override that just tweaks a
    // tunable) must NOT silently activate the engine — absence => false.
    expect(mergeFlowConfig({ sla: { approvalHours: 8 } }).enabled).toBe(false);
    expect(mergeFlowConfig({}).enabled).toBe(false);
  });
  it('honors an explicit enabled:true (a human flipped the master flag)', () => {
    expect(mergeFlowConfig({ enabled: true }).enabled).toBe(true);
  });
  it('ignores a non-boolean enabled and stays disabled (fails toward off)', () => {
    expect(mergeFlowConfig({ enabled: 'yes' }).enabled).toBe(false);
    expect(mergeFlowConfig({ enabled: 1 }).enabled).toBe(false);
  });
});

describe('validateFlowConfig', () => {
  it('accepts the default config', () => {
    expect(validateFlowConfig(DEFAULT_FLOW_CONFIG)).toEqual({ ok: true, errors: [] });
  });
  it('rejects a non-positive approvalHours', () => {
    const r = validateFlowConfig(mergeFlowConfig({ sla: { approvalHours: 0 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('sla.approvalHours must be a positive number');
  });
  it('rejects a negative blockedDays', () => {
    const r = validateFlowConfig(mergeFlowConfig({ sla: { blockedDays: -1 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('sla.blockedDays must be a non-negative number');
  });
  it('rejects staleDays < nudgeDays', () => {
    const r = validateFlowConfig(mergeFlowConfig({ aging: { nudgeDays: 30, staleDays: 10 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('aging.staleDays must be >= aging.nudgeDays');
  });
  it('rejects a non-integer aging threshold', () => {
    const r = validateFlowConfig(mergeFlowConfig({ aging: { nudgeDays: 1.5 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('aging.nudgeDays must be a positive integer');
  });
  it('rejects a negative wip limit', () => {
    const r = validateFlowConfig(mergeFlowConfig({ wip: { 'In Progress': -2 } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('wip["In Progress"] must be a non-negative integer (0 = no limit)');
  });
  it('accepts a wip limit of 0 (no limit)', () => {
    const r = validateFlowConfig(mergeFlowConfig({ wip: { 'In Progress': 0 } }));
    expect(r.ok).toBe(true);
  });
  it('rejects a non-positive complexity.lowMax', () => {
    const r = validateFlowConfig(mergeFlowConfig({ tierPolicy: { complexity: { lowMax: 0 } } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('tierPolicy.complexity.lowMax must be a positive integer');
  });
  it('rejects a tamper-weakened complexity.lowMax above the anti-bypass ceiling (H2)', () => {
    const r = validateFlowConfig(mergeFlowConfig({ tierPolicy: { complexity: { lowMax: MAX_COMPLEXITY_LOWMAX + 1 } } }));
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.startsWith('tierPolicy.complexity.lowMax must be <='))).toBe(true);
  });
  it('rejects an absurd complexity.lowMax (gate-bypass attempt)', () => {
    expect(validateFlowConfig(mergeFlowConfig({ tierPolicy: { complexity: { lowMax: 9999 } } })).ok).toBe(false);
  });
  it('accepts complexity.lowMax exactly at the ceiling', () => {
    expect(validateFlowConfig(mergeFlowConfig({ tierPolicy: { complexity: { lowMax: MAX_COMPLEXITY_LOWMAX } } })).ok).toBe(true);
  });
  it('rejects an empty securityImpactOptions list (built directly — merge would fall back to defaults)', () => {
    const cfg = { ...DEFAULT_FLOW_CONFIG, tierPolicy: { ...DEFAULT_FLOW_CONFIG.tierPolicy, securityImpactOptions: [] } };
    const r = validateFlowConfig(cfg);
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('tierPolicy.securityImpactOptions must be a non-empty array');
  });
  it('rejects securityImpactOptions missing the None sentinel', () => {
    const r = validateFlowConfig(mergeFlowConfig({ tierPolicy: { securityImpactOptions: ['Auth/AuthZ'] } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('tierPolicy.securityImpactOptions must include "None"');
  });
  it('rejects a non-boolean enabled flag (the master kill-switch must be a real boolean)', () => {
    const cfg = { ...DEFAULT_FLOW_CONFIG, enabled: 'yes' };
    const r = validateFlowConfig(cfg);
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('enabled must be a boolean');
  });
  it('accepts the default disabled config (enabled:false, escalateTo:null)', () => {
    expect(validateFlowConfig(DEFAULT_FLOW_CONFIG).ok).toBe(true);
  });
  it('rejects a blank approverRole', () => {
    const r = validateFlowConfig(mergeFlowConfig({ tierPolicy: { approverRole: '   ' } }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('tierPolicy.approverRole must be a non-empty string');
  });
  it('reports every missing section for an empty object', () => {
    const r = validateFlowConfig({});
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(expect.arrayContaining([
      'tierPolicy is missing',
      'sla is missing',
      'aging is missing',
      'wip is missing',
    ]));
  });
});
