// Abandoned-work governance config store (pure, no @forge/*).
// Mirrors lib/flowconfig.js. Thresholds are all in days; the module-lead map
// is a storage:app config (default empty). Fall-through is graceful when a
// module has no lead (rung 2 skipped → rung 3 triage queue).

export const DEFAULTS = {
  // S1: unassigned + stale (days of no update while unassigned)
  s1StaleThreshold: 30,
  // S3: open bug age (days since creation)
  s3BugAgeThreshold: 90,
  // S4: stuck-in-Resolved without closing (days since resolution)
  s4ResolvedThreshold: 30,
  // S6: stale aging-WIP (days since last statusCategory change, In Progress)
  s6AgingWipThreshold: 30,
  // Module lead map: { [moduleKey]: accountId }. Default empty = no leads defined.
  // This is a must-create dependency: no such mapping exists in Jira today.
  // The platform-engineer must create/seed this config before rung 2 of the
  // owner-derivation chain can fire. Graceful fall-through when absent/empty.
  moduleLeadMap: {},
  // Triage destination: the accountId (or a label/component key) that receives
  // ownership when no owner is derivable from rungs 1–2. Must be populated by
  // the platform-engineer at provisioning time.
  triageDestination: null,
  // Governance escalation: who receives escalations when a triage-routed item
  // is still untouched after escalationThreshold days.
  governanceDestination: null,
  escalationThreshold: 30,
};

// Validate an effective (post-merge) config. Returns { ok, errors }.
export function validateAbandonedConfig(cfg) {
  const errors = [];
  const c = cfg || {};
  const posInt = (k) => {
    const v = c[k];
    if (!Number.isInteger(v) || v <= 0) errors.push(`${k} must be a positive integer`);
  };
  posInt('s1StaleThreshold');
  posInt('s3BugAgeThreshold');
  posInt('s4ResolvedThreshold');
  posInt('s6AgingWipThreshold');
  posInt('escalationThreshold');
  if (c.moduleLeadMap !== null && typeof c.moduleLeadMap !== 'object') {
    errors.push('moduleLeadMap must be an object');
  }
  return { ok: errors.length === 0, errors };
}

// Merge caller overrides onto the defaults. Nested moduleLeadMap merges per-key.
export function mergeAbandonedConfig(overrides = {}) {
  const o = overrides || {};
  return {
    ...DEFAULTS,
    ...o,
    moduleLeadMap: { ...DEFAULTS.moduleLeadMap, ...(o.moduleLeadMap || {}) },
  };
}
