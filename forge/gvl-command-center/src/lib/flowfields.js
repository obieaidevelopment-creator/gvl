// Pure adapters between a Jira issue's raw `fields` object and the tier engine.
// Keeps all field-id / payload-shape knowledge out of the glue so the trigger
// handler stays a thin wire. No @forge/* imports — unit-tested.
import { customfieldKey } from './fieldmap';

// Spec field ids (sandbox). Change Tier = cf_10845, Security/Data Impact = cf_10846;
// Requires Approval (existing) = cf_10739, Story Points = cf_10023 (from the field map).
export const FLOW_FIELD_IDS = { changeTier: 10845, secImpact: 10846, reqAppr: 10739, sp: 10023 };

// Sentinel for an unreadable/malformed Security/Data Impact value. It is a non-None
// string, so hasSecurityTrigger() treats it as impact-present ⇒ High ⇒ gated. This
// makes an unexpected field shape fail TOWARD the gate, never away from it (H4).
export const MALFORMED_SECURITY_IMPACT = 'Unreadable security/data impact';

// Normalize a raw Security/Data Impact field value to the engine's string[] of
// selected options. Unset (null/undefined) is the legitimate empty case. Any other
// non-array shape is malformed and fails toward gated via the sentinel.
function normalizeSecurityImpact(sec) {
  if (sec == null) return [];
  if (Array.isArray(sec)) return sec.map((o) => (o && o.value) || o).filter(Boolean);
  return [MALFORMED_SECURITY_IMPACT];
}

// Normalize a Jira `fields` object into the tier-engine input plus the current
// Change Tier / Requires Approval values (for the escalate-only reconcile).
export function buildEngineInput(jiraFields, fieldIds = FLOW_FIELD_IDS) {
  const f = jiraFields || {};
  const ids = fieldIds || FLOW_FIELD_IDS;
  const sec = f[customfieldKey(ids.secImpact)];
  const sp = f[customfieldKey(ids.sp)];
  const tier = f[customfieldKey(ids.changeTier)];
  const reqAppr = f[customfieldKey(ids.reqAppr)];
  return {
    input: {
      securityImpact: normalizeSecurityImpact(sec),
      labels: Array.isArray(f.labels) ? [...f.labels] : [],
      fixVersions: Array.isArray(f.fixVersions) ? f.fixVersions.map((v) => v && v.name).filter(Boolean) : [],
      storyPoints: typeof sp === 'number' && Number.isFinite(sp) ? sp : null,
      complexity: null, // no dedicated complexity field in sandbox; SP proxy only (see open_questions)
    },
    currentTier: (tier && tier.value) || '',
    currentRequiresApproval: (reqAppr && reqAppr.value) || null,
  };
}

// Build the Jira PUT body that stamps the effective Change Tier + Requires Approval.
// Returns null when planTier decided no write is needed (idempotent triggers).
export function buildStampBody(plan, fieldIds = FLOW_FIELD_IDS) {
  if (!plan || !plan.write) return null;
  const ids = fieldIds || FLOW_FIELD_IDS;
  return {
    fields: {
      [customfieldKey(ids.changeTier)]: { value: plan.effectiveTier },
      [customfieldKey(ids.reqAppr)]: { value: plan.requiresApproval },
    },
  };
}
