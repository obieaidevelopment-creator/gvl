// Abandoned-work detection: pure detectors for S1–S6 and the 4-rung owner-derivation chain.
// No @forge/* — all Jira data arrives pre-fetched from the executor (abandonedservice.js).
//
// Architecture note (S2/S5):
//   S2 (closed-parent / open-child) and S5 (deactivated assignee) cannot be expressed as
//   a single JQL count — they require a hierarchy walk (S2) or a user-directory cross-ref
//   (S5). These signals are NOT wired through the generic metricservice/getMetric path.
//   Instead the scheduled executor fetches the raw issues + enrichment maps:
//     • parentStatusById: { [parentKey]: 'done' | 'inProgress' | 'todo' }
//     • parentOwnerById:  { [parentKey]: accountId | null }
//     • userActiveById:   { [accountId]: boolean }
//     • moduleLeadMap:    { [moduleKey]: accountId } (from abandoned config — may be empty)
//   and passes them into the pure classifyXxx / deriveOwner functions here.
//
// S5 user-active path:
//   The executor uses the Forge user API (/rest/api/3/user?accountId=...) to determine
//   whether an assignee's account is active. This is the primary S5 path. The Jira JQL
//   predicate `inactiveUsers()` is unverified at time of writing — the platform-engineer
//   must verify it on sandbox at G4. The fallback (Forge user API) is what is tested here.

import { DEFAULTS } from './abandonedconfig';

const DAY_MS = 86400000;

// ------- helpers -------

function ageDays(dateStr, nowMs) {
  if (!dateStr) return null;
  const d = Date.parse(dateStr);
  if (Number.isNaN(d)) return null;
  return Math.floor((nowMs - d) / DAY_MS);
}

// ------- S1: orphaned (unassigned + stale) -------
// An issue is S1 if it is open (statusCategory != Done), has no assignee, and has
// not been updated in >= s1StaleThreshold days.
export function classifyS1(issue, { nowMs, thresholds } = {}) {
  const t = (thresholds && thresholds.s1StaleThreshold) ?? DEFAULTS.s1StaleThreshold;
  const f = issue && issue.fields;
  if (!f) return false;
  if (f.statusCategory && f.statusCategory.key === 'done') return false;
  if (f.assignee) return false;
  const age = ageDays(f.updated, nowMs);
  return age != null && age >= t;
}

// ------- S2: closed-parent / open-child (hierarchy walk) -------
// An issue is S2 if its statusCategory is not Done and its parent's statusCategory IS Done.
// The parent status is supplied via the pre-fetched parentStatusById enrichment map.
// "parent" is looked up via issue.fields.parent.key (standard Jira parent link).
export function classifyS2(issue, { parentStatusById } = {}) {
  const f = issue && issue.fields;
  if (!f) return false;
  // Issue must be open
  if (f.statusCategory && f.statusCategory.key === 'done') return false;
  const parentKey = f.parent && f.parent.key;
  if (!parentKey || !parentStatusById) return false;
  const pStatus = parentStatusById[parentKey];
  return pStatus === 'done';
}

// ------- S3: aged open bug -------
// A bug is S3 if it is open and was created >= s3BugAgeThreshold days ago.
export function classifyS3(issue, { nowMs, thresholds } = {}) {
  const t = (thresholds && thresholds.s3BugAgeThreshold) ?? DEFAULTS.s3BugAgeThreshold;
  const f = issue && issue.fields;
  if (!f) return false;
  if (f.statusCategory && f.statusCategory.key === 'done') return false;
  const typeName = (f.issuetype && f.issuetype.name) ? f.issuetype.name.toLowerCase() : '';
  if (typeName !== 'bug') return false;
  const age = ageDays(f.created, nowMs);
  return age != null && age >= t;
}

// ------- S4: resolved-but-not-closed -------
// An issue is S4 if its status name is "Resolved" (or statusCategory is a "done" transient
// — we check status.name === 'Resolved' which the UGVL v2 workflow uses as the intermediate
// "shipped but not released/closed" gate) and the resolution date is >= s4ResolvedThreshold days ago.
// We use statuscategorychangedate as the proxy for when it entered the Resolved status
// (exact date of the resolution-status transition). Open to field-map refinement.
export function classifyS4(issue, { nowMs, thresholds } = {}) {
  const t = (thresholds && thresholds.s4ResolvedThreshold) ?? DEFAULTS.s4ResolvedThreshold;
  const f = issue && issue.fields;
  if (!f) return false;
  // Must be in "Resolved" status (not yet Closed/Done)
  const statusName = f.status && f.status.name ? f.status.name : '';
  if (statusName !== 'Resolved') return false;
  const age = ageDays(f.statuscategorychangedate, nowMs);
  return age != null && age >= t;
}

// ------- S5: owner deactivated -------
// An issue is S5 if it has an assignee whose account is not active.
// The user active state is supplied via the pre-fetched userActiveById enrichment map.
// If the assignee is not in the map, default to considering them active (conservative).
export function classifyS5(issue, { userActiveById } = {}) {
  const f = issue && issue.fields;
  if (!f) return false;
  if (f.statusCategory && f.statusCategory.key === 'done') return false;
  const assigneeId = f.assignee && f.assignee.accountId;
  if (!assigneeId || !userActiveById) return false;
  // If user not in map -> conservative default: treat as active (no false positives)
  if (!(assigneeId in userActiveById)) return false;
  return userActiveById[assigneeId] === false;
}

// ------- S6: stale aging-WIP -------
// An issue is S6 if it is In Progress and the statusCategory change date is
// >= s6AgingWipThreshold days ago. Reuses the aging-wip registry bucketing logic.
export function classifyS6(issue, { nowMs, thresholds } = {}) {
  const t = (thresholds && thresholds.s6AgingWipThreshold) ?? DEFAULTS.s6AgingWipThreshold;
  const f = issue && issue.fields;
  if (!f) return false;
  if (!f.statusCategory || f.statusCategory.key !== 'indeterminate') return false; // "In Progress" = indeterminate
  const age = ageDays(f.statuscategorychangedate, nowMs);
  return age != null && age >= t;
}

// ------- Owner derivation (4-rung chain) -------
// Rung 1: parent-issue owner (assignee or reporter of the parent)
// Rung 2: module lead (from moduleLeadMap config — may be empty)
// Rung 3: triage destination (config — may be null)
// Rung 4: governance escalation (config — may be null)
// Returns { accountId, rung } where rung is 1–4, or { accountId: null, rung: null } when
// no rung resolves (module-lead not configured AND no triage/governance set).
export function deriveOwner(issue, {
  parentOwnerById = {},
  moduleLeadMap = {},
  moduleFieldKey = null,
  triageDestination = null,
  governanceDestination = null,
} = {}) {
  const f = issue && issue.fields;

  // Rung 1: parent owner
  const parentKey = f && f.parent && f.parent.key;
  if (parentKey && parentOwnerById[parentKey]) {
    return { accountId: parentOwnerById[parentKey], rung: 1 };
  }

  // Rung 2: module lead (moduleLeadMap key = module value e.g. "CVI")
  // Module is the custom-field whose key is moduleFieldKey (e.g. "customfield_10746").
  // The value is an option with a `.value` string property (Jira select field).
  const moduleValue = f && moduleFieldKey && f[moduleFieldKey] && f[moduleFieldKey].value;
  if (moduleValue && moduleLeadMap[moduleValue]) {
    return { accountId: moduleLeadMap[moduleValue], rung: 2 };
  }

  // Rung 3: triage queue
  if (triageDestination) {
    return { accountId: triageDestination, rung: 3 };
  }

  // Rung 4: governance escalation
  if (governanceDestination) {
    return { accountId: governanceDestination, rung: 4 };
  }

  // No rung resolved — must-create dependency (module-lead + triage) is absent
  return { accountId: null, rung: null };
}

// ------- Classify all scenarios for one issue -------
// Returns the set of triggered scenario ids (e.g. ['S1','S3']) — an issue may hit
// multiple signals. Returns [] for a clean issue.
export function classifyIssue(issue, ctx) {
  const hits = [];
  if (classifyS1(issue, ctx)) hits.push('S1');
  if (classifyS2(issue, ctx)) hits.push('S2');
  if (classifyS3(issue, ctx)) hits.push('S3');
  if (classifyS4(issue, ctx)) hits.push('S4');
  if (classifyS5(issue, ctx)) hits.push('S5');
  if (classifyS6(issue, ctx)) hits.push('S6');
  return hits;
}

// ------- Full-corpus detection (runs in the executor over a paginated issue set) -------
// Given a list of pre-fetched issues and the enrichment context, returns a flat list of
// flagged-item objects ready for storage and rendering. Each item:
//   { key, summary, scenarios, derivedOwner, module, issuetype, status, updatedAge, createdAge }
// Empty corpus → empty list (null-honoring: never a fabricated count).
export function detectAbandoned(issues, ctx) {
  if (!issues || !issues.length) return [];

  const moduleFieldKey = ctx.moduleFieldKey || null;
  const ownerCtx = {
    parentOwnerById: ctx.parentOwnerById || {},
    moduleLeadMap: ctx.moduleLeadMap || {},
    moduleFieldKey,
    triageDestination: ctx.triageDestination || null,
    governanceDestination: ctx.governanceDestination || null,
  };

  const result = [];
  for (const issue of issues) {
    const scenarios = classifyIssue(issue, ctx);
    if (!scenarios.length) continue;
    const f = issue.fields || {};
    result.push({
      key: issue.key,
      summary: f.summary || '',
      scenarios,
      derivedOwner: deriveOwner(issue, ownerCtx),
      module: moduleFieldKey && f[moduleFieldKey] ? f[moduleFieldKey].value : null,
      issuetype: f.issuetype ? f.issuetype.name : null,
      status: f.status ? f.status.name : null,
      updatedAge: ageDays(f.updated, ctx.nowMs),
      createdAge: ageDays(f.created, ctx.nowMs),
    });
  }
  return result;
}

// ------- JQL builders for S1/S3/S4/S6 (JQL-expressible signals) -------
// S2 and S5 require Forge-side enrichment (hierarchy walk / user API) — no JQL builder.
// These are used by the registry entries and the executor for the initial broad fetch.
// `m` is the effective field map; `thresholds` are from the merged config.
// Note: `statuscategorychangedate <= "-Nd"` uses Jira date-math notation; the
// LESS_THAN_EQUALS / LESS_THAN distinction is an Automation-rule-builder constraint, NOT
// a JQL constraint — `<=` in JQL works fine.
export function abandonedJql(scenario, thresholds, m) {
  const t = { ...DEFAULTS, ...(thresholds || {}) };
  const proj = m && m.projects && m.projects.main ? m.projects.main : 'UGVL';
  switch (scenario) {
    case 'S1':
      return `project=${proj} AND statusCategory != Done AND assignee is EMPTY AND updated <= "-${t.s1StaleThreshold}d"`;
    case 'S3':
      return `project=${proj} AND issuetype = Bug AND statusCategory != Done AND created <= "-${t.s3BugAgeThreshold}d"`;
    case 'S4':
      // status = "Resolved" targets the intermediate Resolved status in the v2 workflow
      // that is not yet Done/Closed. statuscategorychangedate is the proxy for when it entered.
      return `project=${proj} AND status = Resolved AND statuscategorychangedate <= "-${t.s4ResolvedThreshold}d"`;
    case 'S6':
      return `project=${proj} AND statusCategory = "In Progress" AND statuscategorychangedate <= "-${t.s6AgingWipThreshold}d"`;
    default:
      return null;
  }
}
