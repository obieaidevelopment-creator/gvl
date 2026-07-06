// Pure tier engine (spec §1, the trust anchor). Derives the Change Tier and the
// derived Requires Approval gate from an issue's risk signals, then reconciles that
// against any human-set Change Tier under the escalate-only anti-gaming policy.
// No @forge/* imports — exhaustively unit-tested. The glue (src/flowservice.js)
// extracts the normalized input from the Jira issue and stamps the result.

export const TIER = { STANDARD: 'Standard', NORMAL: 'Normal', HIGH: 'High' };

// Risk ordering for the escalate-only comparison.
const RANK = { [TIER.STANDARD]: 0, [TIER.NORMAL]: 1, [TIER.HIGH]: 2 };

// Standard skips the separate Jira approval; Normal/High are gated (§1).
export function requiresApprovalFor(tier) {
  return tier === TIER.STANDARD ? 'No' : 'Yes';
}

// A Fix Version that is a major release (X.0.0, X>=1). Tolerates labelled names
// like "Release 2.0.0" / "v2.0.0" by extracting the first semver triple.
export function isMajorSemver(version) {
  if (typeof version !== 'string') return false;
  const m = version.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  const [, major, minor, patch] = m.map(Number);
  return major >= 1 && minor === 0 && patch === 0;
}

// Any selected Security/Data Impact option other than None is a §5.5.1 trigger.
export function hasSecurityTrigger(securityImpact) {
  if (!Array.isArray(securityImpact)) return false;
  return securityImpact.some((v) => typeof v === 'string' && v.trim() && v !== 'None');
}

// Resolve complexity. An explicit grooming value (low/high) wins; otherwise the
// Story-Points proxy establishes LOW only (SP <= lowMax). A large SP is NOT promoted
// to high — it just isn't provably low, which lands the issue on Normal.
export function resolveComplexity(issueFields, policy) {
  const f = issueFields || {};
  if (f.complexity === 'low' || f.complexity === 'high') return f.complexity;
  const lowMax = policy && policy.complexity ? policy.complexity.lowMax : 3;
  if (typeof f.storyPoints === 'number' && Number.isFinite(f.storyPoints)) {
    return f.storyPoints <= lowMax ? 'low' : null;
  }
  return null;
}

// Derive the tier from risk signals (top-down, first match wins; fail-safe = Normal).
export function computeTier(issueFields, policy) {
  const f = issueFields || {};
  const p = policy || {};
  const signals = p.highSignals || {};
  const highLabels = new Set((signals.labels || []).map((l) => String(l).toLowerCase()));
  const labels = (f.labels || []).map((l) => String(l).toLowerCase());

  const securityTrigger = hasSecurityTrigger(f.securityImpact);
  const labelTrigger = labels.some((l) => highLabels.has(l));
  const semverTrigger = signals.majorSemver === false
    ? false
    : (f.fixVersions || []).some(isMajorSemver);
  const complexity = resolveComplexity(f, p);

  let tier;
  if (securityTrigger || labelTrigger || semverTrigger || complexity === 'high') {
    tier = TIER.HIGH;
  } else if (complexity === 'low' && !securityTrigger) {
    tier = TIER.STANDARD;
  } else {
    tier = TIER.NORMAL;
  }
  return { tier, requiresApproval: requiresApprovalFor(tier) };
}

const knownTier = (t) => t === TIER.STANDARD || t === TIER.NORMAL || t === TIER.HIGH;

// Reconcile a human-set Change Tier against the derived tier under the escalate-only
// policy (§1): empty/unknown -> set derived; equal -> noop; escalated up -> honor;
// downgraded below derived -> revert (or, if the editor is an approver, allow + audit).
export function reconcileTier(currentTier, derivedTier, opts = {}) {
  if (!knownTier(currentTier)) return { effectiveTier: derivedTier, action: 'set' };
  if (currentTier === derivedTier) return { effectiveTier: currentTier, action: 'noop' };
  if (RANK[currentTier] > RANK[derivedTier]) return { effectiveTier: currentTier, action: 'honor' };
  // currentTier is below derived (a downgrade)
  if (opts.isApprover) return { effectiveTier: currentTier, action: 'downgrade' };
  return { effectiveTier: derivedTier, action: 'revert' };
}

// Full plan: derive, reconcile, decide the effective Requires Approval and whether a
// write is needed, and produce an audit note for reverts/approver-downgrades.
export function planTier(issueFields, policy, ctx = {}) {
  const { tier: derivedTier } = computeTier(issueFields, policy);
  const { effectiveTier, action } = reconcileTier(ctx.currentTier, derivedTier, {
    isApprover: !!ctx.isApprover,
  });
  const requiresApproval = requiresApprovalFor(effectiveTier);
  const tierChanged = ctx.currentTier !== effectiveTier;
  const gateChanged = (ctx.currentRequiresApproval || null) !== requiresApproval;
  const write = tierChanged || gateChanged;

  let audit = null;
  if (action === 'revert') {
    audit = `Change Tier reverted to ${derivedTier}: the derived risk tier may only be `
      + 'escalated up, not lowered (escalate-only policy). Ask the Tech Lead / PSA approver '
      + 'to downgrade if this is intended.';
  } else if (action === 'downgrade') {
    audit = `Change Tier downgraded to ${effectiveTier} from the derived ${derivedTier} `
      + 'by an approver (escalate-only policy — approver downgrade allowed, audited).';
  }

  return { derivedTier, effectiveTier, requiresApproval, action, write, audit };
}
