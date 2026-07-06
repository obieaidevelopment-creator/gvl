// Field / project-constant mapping for the Command Center.
// The custom-field IDs, issue-type IDs, module list and project keys are all
// SANDBOX-SPECIFIC (runbook §7). Prod IDs differ, so they live here as overridable
// defaults (persisted overrides in storage:app via src/config.js) instead of being
// hardcoded across the resolver. Pure module — no @forge/* imports.

export const DEFAULT_FIELD_MAP = {
  customFields: {
    module: 10746,
    sp: 10023,
    implBy: 10737,
    reqAppr: 10739,
    humanVal: 10738,
    slip: 10779,
    target: 10121,
    baseline: 10740,
    ccbTrd: 10699,
    changeTier: 10845,
    secImpact: 10846,
    // T-053: rollup/forecast fields, migrated from the laptop cron sync_sizing_and_forecasting.py
    // (design spec §3B) + slip_precompute.py's Delivery Slip. Read by rollupservice.js.
    sizing: 10614,
    expectedSp: 10615,
    rollupActual: 10616,
    rollupCompleted: 10617,
    tshirtProgress: 10618,
    actualProgress: 10619,
    remainingWeeks: 10620,
    requiredRunRate: 10621,
    deliveryRisk: 10622,
    startDate: 10015,
  },
  issueTypes: {
    techTask: 10046,
    qaTask: 10202,
  },
  modules: ['CVI', 'MVL', 'PTF', 'EIA', 'VFD'],
  // T-045: CCB (project id 10333) was migrated into UGVL as "Change Request"/"Post-Mortem"
  // issue types then archived — project=CCB now returns zero issues. `ccb` points at the
  // migrated location (== main); queries.js/registry.js narrow to the migrated subset via an
  // issuetype-name clause, never via this key alone.
  projects: {
    main: 'UGVL',
    ccb: 'UGVL',
  },
};

// Merge persisted overrides onto the defaults. Nested id maps merge per-key (so a
// partial override only changes the named ids); `modules` is replaced wholesale when a
// non-empty array is supplied. Never mutates DEFAULT_FIELD_MAP.
export function mergeFieldMap(overrides = {}) {
  const o = overrides || {};
  return {
    customFields: { ...DEFAULT_FIELD_MAP.customFields, ...(o.customFields || {}) },
    issueTypes: { ...DEFAULT_FIELD_MAP.issueTypes, ...(o.issueTypes || {}) },
    modules:
      Array.isArray(o.modules) && o.modules.length
        ? [...o.modules]
        : [...DEFAULT_FIELD_MAP.modules],
    projects: { ...DEFAULT_FIELD_MAP.projects, ...(o.projects || {}) },
  };
}

// Validate the SHAPE of an effective (post-merge) field map. Pure — checks types and
// ranges only; it does NOT verify the ids exist in Jira (that's the live probe in
// src/config.js + reconcileProbe). Returns { ok, errors }.
export function validateFieldMap(map) {
  const errors = [];
  const m = map || {};
  const checkIds = (obj, label) => {
    if (!obj || typeof obj !== 'object') {
      errors.push(`${label} is missing`);
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (!Number.isInteger(v) || v <= 0) {
        errors.push(`${label}.${k} must be a positive integer`);
      }
    }
  };
  checkIds(m.customFields, 'customFields');
  checkIds(m.issueTypes, 'issueTypes');
  if (!Array.isArray(m.modules) || m.modules.length === 0) {
    errors.push('modules must be a non-empty array');
  } else if (m.modules.some((x) => typeof x !== 'string' || !x.trim())) {
    errors.push('modules must contain only non-empty strings');
  }
  if (!m.projects || typeof m.projects !== 'object') {
    errors.push('projects is missing');
  } else {
    for (const k of ['main', 'ccb']) {
      if (typeof m.projects[k] !== 'string' || !m.projects[k].trim()) {
        errors.push(`projects.${k} must be a non-empty string`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// Build the Jira field reference for a custom-field numeric id.
export function customfieldKey(id) {
  return `customfield_${id}`;
}

// Build the JQL custom-field reference for a numeric id (e.g. cf[10779]).
export function cfJql(id) {
  return `cf[${id}]`;
}

// Flatten the custom fields of a map into probe targets.
export function collectCustomFields(map) {
  const cf = (map && map.customFields) || {};
  return Object.entries(cf).map(([name, id]) => ({ name, id, key: customfieldKey(id) }));
}

// Reconcile the map's custom fields against the field ids/keys that actually exist in
// Jira. `existingKeys` is the list of field `id`s from GET /rest/api/3/field (custom
// fields report id === key === "customfield_NNNNN"). Pure.
export function reconcileProbe(map, existingKeys) {
  const present = new Set(existingKeys || []);
  const checked = collectCustomFields(map).map((c) => ({ ...c, exists: present.has(c.key) }));
  return {
    ok: checked.every((c) => c.exists),
    present: checked.filter((c) => c.exists),
    missing: checked.filter((c) => !c.exists),
  };
}
