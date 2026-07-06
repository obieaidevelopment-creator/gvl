// Flow control-plane configuration (spec §4) — pure defaults / merge / validation.
// All flow tunables live as admin-editable, versioned config in storage:app; the
// storage get/set wrapper is glue (src/flowservice.js). This module is the pure
// contract: the default config, a non-mutating merge of persisted overrides onto the
// defaults, and shape validation. No @forge/* imports.

// SOP §5.5.1 security-impact questions, verbatim; any non-None selection ⇒ High tier.
export const SECURITY_IMPACT_OPTIONS = [
  'Auth/AuthZ',
  'Cryptography',
  'Security logging/monitoring',
  'Bulk/sensitive data access',
  'Data upload/download',
  'New/modified integration or trust boundary',
  'New PII/sensitive data',
  'None',
];

export const DEFAULT_FLOW_CONFIG = {
  // Master kill-switch (spec §5 "BUILT DISABLED"). Default false: the deploy ships the
  // engine inert. The issue-event tier trigger and BOTH scheduled executors (aging sweep
  // + SLA nudge) are no-ops until a human flips this flag in the control-plane config.
  // Fail-safe: while disabled the engine never stamps Change Tier, and the native side
  // treats an empty Change Tier as Normal ⇒ gated — so nothing slips the approval gate.
  enabled: false,
  tierPolicy: {
    securityImpactOptions: SECURITY_IMPACT_OPTIONS,
    complexity: { proxyField: 'Story Points', lowMax: 3 },
    highSignals: { majorSemver: true, labels: ['hotfix', 'emergency'] },
    fastPath: { requireSonarGreen: true, requireBuildGreen: true, requirePRReview: true },
    approverRole: 'Tech Lead',
  },
  // escalateTo: the unset sentinel `null` means "no escalation target configured" — the
  // SLA-breach nudge still posts a comment, but names no one. We deliberately do NOT
  // hardcode a person/role here: in the disabled-by-default posture there is no verified
  // escalation contact, so the honest default is comment-only until an admin sets one.
  sla: { approvalHours: 24, blockedDays: 3, escalateTo: null },
  aging: { nudgeDays: 14, staleDays: 180 },
  wip: { 'In Progress': 0, 'In Test': 0 }, // 0 = no limit
};

const dflt = DEFAULT_FLOW_CONFIG;

// Merge persisted overrides onto the defaults. Nested objects merge per-key except
// `wip` (replaced wholesale when supplied — it is a free-form status→limit map) and
// the security-impact / label arrays (replaced wholesale when a non-empty array is
// given). Never mutates DEFAULT_FLOW_CONFIG.
export function mergeFlowConfig(overrides = {}) {
  const o = overrides || {};
  const tp = o.tierPolicy || {};
  const arr = (v, fallback) => (Array.isArray(v) && v.length ? [...v] : [...fallback]);
  return {
    // Only an explicit boolean true can enable the engine; anything else (absent,
    // string, number, null) falls back to the disabled default — fail toward off.
    enabled: typeof o.enabled === 'boolean' ? o.enabled : dflt.enabled,
    tierPolicy: {
      securityImpactOptions: arr(tp.securityImpactOptions, dflt.tierPolicy.securityImpactOptions),
      complexity: { ...dflt.tierPolicy.complexity, ...(tp.complexity || {}) },
      highSignals: {
        majorSemver:
          tp.highSignals && typeof tp.highSignals.majorSemver === 'boolean'
            ? tp.highSignals.majorSemver
            : dflt.tierPolicy.highSignals.majorSemver,
        labels: arr(tp.highSignals && tp.highSignals.labels, dflt.tierPolicy.highSignals.labels),
      },
      fastPath: { ...dflt.tierPolicy.fastPath, ...(tp.fastPath || {}) },
      approverRole:
        typeof tp.approverRole === 'string' ? tp.approverRole : dflt.tierPolicy.approverRole,
    },
    sla: { ...dflt.sla, ...(o.sla || {}) },
    aging: { ...dflt.aging, ...(o.aging || {}) },
    wip: o.wip && typeof o.wip === 'object' ? { ...o.wip } : { ...dflt.wip },
  };
}

// Anti-tamper ceiling on the complexity proxy: a persisted huge lowMax would mark
// nearly every issue "low complexity" ⇒ Standard ⇒ silently bypass the approval gate
// via the complexity arm. 20 story points is already an outsized "low" story.
export const MAX_COMPLEXITY_LOWMAX = 20;

const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNegNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;

// Validate the SHAPE of an effective (post-merge) flow config. Pure. Returns { ok, errors }.
export function validateFlowConfig(cfg) {
  const errors = [];
  const c = cfg || {};

  // enabled — the master kill-switch must be a real boolean (post-merge it always is).
  if (typeof c.enabled !== 'boolean') errors.push('enabled must be a boolean');

  // tierPolicy
  if (!c.tierPolicy || typeof c.tierPolicy !== 'object') {
    errors.push('tierPolicy is missing');
  } else {
    const tp = c.tierPolicy;
    if (!Array.isArray(tp.securityImpactOptions) || tp.securityImpactOptions.length === 0) {
      errors.push('tierPolicy.securityImpactOptions must be a non-empty array');
    } else if (!tp.securityImpactOptions.includes('None')) {
      errors.push('tierPolicy.securityImpactOptions must include "None"');
    }
    if (!tp.complexity || !isPosInt(tp.complexity.lowMax)) {
      errors.push('tierPolicy.complexity.lowMax must be a positive integer');
    } else if (tp.complexity.lowMax > MAX_COMPLEXITY_LOWMAX) {
      errors.push(`tierPolicy.complexity.lowMax must be <= ${MAX_COMPLEXITY_LOWMAX} `
        + '(a higher value would mark nearly all work low-complexity and bypass the gate)');
    }
    if (typeof tp.approverRole !== 'string' || !tp.approverRole.trim()) {
      errors.push('tierPolicy.approverRole must be a non-empty string');
    }
  }

  // sla
  if (!c.sla || typeof c.sla !== 'object') {
    errors.push('sla is missing');
  } else {
    if (!isPosNum(c.sla.approvalHours)) errors.push('sla.approvalHours must be a positive number');
    if (!isNonNegNum(c.sla.blockedDays)) errors.push('sla.blockedDays must be a non-negative number');
    if (c.sla.escalateTo != null && typeof c.sla.escalateTo !== 'string') {
      errors.push('sla.escalateTo must be a string');
    }
  }

  // aging
  if (!c.aging || typeof c.aging !== 'object') {
    errors.push('aging is missing');
  } else {
    if (!isPosInt(c.aging.nudgeDays)) errors.push('aging.nudgeDays must be a positive integer');
    if (!isPosInt(c.aging.staleDays)) errors.push('aging.staleDays must be a positive integer');
    if (isPosInt(c.aging.nudgeDays) && isPosInt(c.aging.staleDays)
        && c.aging.staleDays < c.aging.nudgeDays) {
      errors.push('aging.staleDays must be >= aging.nudgeDays');
    }
  }

  // wip
  if (!c.wip || typeof c.wip !== 'object') {
    errors.push('wip is missing');
  } else {
    for (const [status, limit] of Object.entries(c.wip)) {
      if (!isNonNegInt(limit)) {
        errors.push(`wip["${status}"] must be a non-negative integer (0 = no limit)`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
