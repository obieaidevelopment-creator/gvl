import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { getAutomationData, runReconcile, runAccessSweep } from './automation';
import { getFieldMapping, saveFieldMapping, probeFieldMapping } from './config';
import { getMetric } from './metricservice';
import { runSnapshot, getSnapshots } from './snapshotservice';
import { getIssues } from './issueservice';
import { getGlobalFilter, setGlobalFilter } from './filterservice';
import { getFlowConfig, saveFlowConfig, publishFlowConfig } from './flowservice';
import { getAbandonedWork } from './abandonedservice';
// T-053 follow-on: on-demand rollup trigger — lets the one-time corpus correction run
// immediately instead of waiting up to 24h for the daily scheduledDaily dispatch.
import { runRollup } from './rollupservice';
// SP-3 (T-040 stage ①): custom-dashboard resolver pair (READ get + MUTATING save).
import { getCustomDashboards, saveCustomDashboards } from './customdashboardservice';
// T-041 P1 Task 3: saved-filter picker source (asUser, READ-only).
import { listJiraFilters } from './filterlistservice';
// T-042 P1 Stage 1: generic reporting engine — runReport (asUser fetch-then-reduce) + listFields
// (asApp field-catalog metadata behind a scope-probe). Both READ (non-mutating, open bucket).
import { runReport, listFields } from './reportservice';
import { listMetrics } from './lib/registry';
import { buildQueries } from './lib/queries';
import { cycleTimeHistory } from './lib/metrics/cycletime';
import { sleSummary, SLE_DEFAULT } from './lib/metrics/sle';
import { adminOnly } from './authz';

// ---- static (non-field-id) constants. Field ids / projects / modules / issue-types now
// come from the effective field map via buildQueries(); see src/lib/queries.js. ----
const YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

// ---- low-level helpers ----
// asApp POST that SURFACES the response status like lib.jira does — { status, ok, json } —
// instead of a bare res.json(). Discarding res.ok let a failed/non-2xx read fall through as an
// error envelope whose missing fields were silently coerced to defaults (count -> 0), masking a
// request failure as real data (T-030). json is parsed defensively (a non-JSON error body -> null).
async function jiraPost(routeObj, body) {
  const res = await api.asApp().requestJira(routeObj, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (e) { json = null; }
  return { status: res.status, ok: res.ok, json };
}

// Resolve a JQL to its approximate issue count. A FAILED or malformed read (non-ok, missing
// json, or a body without a finite `count`) returns null — NOT 0 — so every count-consumer
// composite bands it as "no data" instead of a confident-but-false status (T-030, mirroring the
// T-029 metricservice.approxCount fix). A genuine successful count of 0 is a real state and is
// preserved as 0 (Number.isFinite(0) === true).
async function count(jql) {
  const r = await jiraPost(route`/rest/api/3/search/approximate-count`, { jql });
  return r.ok && r.json && Number.isFinite(r.json.count) ? r.json.count : null;
}

async function searchAll(jql, fields, cap = 2000) {
  let token = null;
  const out = [];
  do {
    const body = { jql, fields, maxResults: 100 };
    if (token) body.nextPageToken = token;
    const r = await jiraPost(route`/rest/api/3/search/jql`, body);
    if (!r.ok || !r.json) break; // failed/malformed page -> stop (mirror lib.searchJql; no throw)
    (r.json.issues || []).forEach((i) => out.push(i));
    token = r.json.nextPageToken;
    if (out.length >= cap) break;
  } while (token);
  return out;
}

const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const days = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);

// ---- KPI computations (all field-id-dependent JQL comes from buildQueries -> Q) ----
async function overview(Q) {
  const o = Q.overview;
  const [soc2Den, soc2Num, done, total, resolved180, ccbOpen] = await Promise.all([
    count(o.soc2Den), count(o.soc2Num), count(o.done), count(o.total), count(o.resolved180), count(o.ccbOpen),
  ]);
  // lead time median over resolved issues
  const resolved = await searchAll(o.lead.jql, o.lead.fields, o.lead.cap);
  const lead = resolved.map((i) => days(i.fields.resolutiondate, i.fields.created)).filter((d) => d >= 0);
  // A null input count (failed read) propagates to a null derived value — never a fabricated
  // 0%/gap (T-030). A real 0 denominator keeps its existing byte-identical behavior (-> 0).
  return {
    soc2Pct: (soc2Num == null || soc2Den == null) ? null : (soc2Den ? Math.round((soc2Num / soc2Den) * 1000) / 10 : 0),
    soc2Num, soc2Den, soc2Gaps: (soc2Den == null || soc2Num == null) ? null : soc2Den - soc2Num,
    deliveredPct: (done == null || total == null) ? null : (total ? Math.round((done / total) * 1000) / 10 : 0),
    done, total, leadMedian: median(lead), resolved180, ccbOpen,
  };
}

async function hours(Q) {
  const [tech, qa] = await Promise.all([
    searchAll(Q.hours.tech.jql, Q.hours.tech.fields, Q.hours.tech.cap),
    searchAll(Q.hours.qa.jql, Q.hours.qa.fields, Q.hours.qa.cap),
  ]);
  const per = {};
  const add = (issues, key) => issues.forEach((i) => {
    const name = i.fields.assignee ? i.fields.assignee.displayName : 'Unassigned';
    per[name] = per[name] || { name, dev: 0, qa: 0 };
    per[name][key] += (i.fields.timespent || 0) / 3600;
  });
  add(tech, 'dev'); add(qa, 'qa');
  const byPerson = Object.values(per)
    .map((p) => ({ name: p.name, dev: Math.round(p.dev), qa: Math.round(p.qa) }))
    .sort((a, b) => (b.dev + b.qa) - (a.dev + a.qa)).slice(0, 12);
  const devTotal = Math.round(tech.reduce((s, i) => s + (i.fields.timespent || 0) / 3600, 0));
  const qaTotal = Math.round(qa.reduce((s, i) => s + (i.fields.timespent || 0) / 3600, 0));
  return { devTotal, qaTotal, byPerson };
}

async function delivery(Q) {
  const rows = await searchAll(Q.delivery.jql, Q.delivery.fields, Q.delivery.cap);
  const slips = rows.map((r) => r.fields[Q.keys.slip]).filter((v) => v != null);
  const slipped = slips.filter((v) => v > 0).length;
  const atRisk = rows
    .map((r) => ({
      key: r.key, summary: r.fields.summary,
      slip: r.fields[Q.keys.slip],
      module: r.fields[Q.keys.module]?.value || '—',
    }))
    .filter((r) => r.slip > 0).sort((a, b) => b.slip - a.slip).slice(0, 10);
  return {
    slipMedian: median(slips), slipped, onTime: slips.length - slipped, slipN: slips.length,
    onTimePct: slips.length ? Math.round(((slips.length - slipped) / slips.length) * 100) : 0,
    atRisk,
  };
}

async function throughput(Q) {
  const byYear = await Promise.all(YEARS.map(async (y) => {
    const [c, r] = await Promise.all([
      count(Q.throughput.created(y)),
      count(Q.throughput.resolved(y)),
    ]);
    return { year: String(y), created: c, resolved: r };
  }));
  const spIssues = await searchAll(Q.throughput.sp.jql, Q.throughput.sp.fields, Q.throughput.sp.cap);
  const spMap = Object.fromEntries(Q.modules.map((mod) => [mod, { module: mod, sp: 0, done: 0 }]));
  spIssues.forEach((i) => {
    const mod = i.fields[Q.keys.module]?.value;
    const sp = i.fields[Q.keys.sp] || 0;
    if (spMap[mod]) {
      spMap[mod].sp += sp;
      if (i.fields.statusCategory?.key === 'done') spMap[mod].done += sp;
    }
  });
  return { byYear, spByModule: Object.values(spMap) };
}

async function quality(Q) {
  const defectByModule = await Promise.all(Q.modules.map(async (mod) => {
    const [bugs, total] = await Promise.all([
      count(Q.quality.bugs(mod)),
      count(Q.quality.total(mod)),
    ]);
    // A failed bugs/total read (null) -> null pct, not a fabricated 0% (T-030); real 0 total -> 0.
    return { module: mod, bugs, total, pct: (bugs == null || total == null) ? null : (total ? Math.round((bugs / total) * 100) : 0) };
  }));
  const [yes, no, humanValidated] = await Promise.all([
    count(Q.quality.yes), count(Q.quality.no), count(Q.quality.humanValidated),
  ]);
  const gaps = await searchAll(Q.quality.gaps.jql, Q.quality.gaps.fields, Q.quality.gaps.cap);
  return {
    defectByModule, approval: { yes, no, humanValidated },
    soc2Gaps: gaps.map((g) => ({ key: g.key, summary: g.fields.summary, module: g.fields[Q.keys.module]?.value || '—' })),
  };
}

async function flow(Q) {
  const [todo, prog, done] = await Promise.all([
    count(Q.flow.todo), count(Q.flow.prog), count(Q.flow.done),
  ]);
  return { statusDist: [{ name: 'To Do', value: todo }, { name: 'In Progress', value: prog }, { name: 'Done', value: done }] };
}

async function ccb(Q) {
  const [total, done, pending, postmortems, trdMissing, fail, crDone] = await Promise.all([
    count(Q.ccb.total), count(Q.ccb.done), count(Q.ccb.pending), count(Q.ccb.postmortems), count(Q.ccb.trdMissing), count(Q.ccb.fail), count(Q.ccb.crDone),
  ]);
  // success = done - fail: if either read failed (null) the outcome is unknown -> null, never a
  // fabricated number/NaN (e.g. null - fail = -fail) (T-030). Scalar counts pass null through.
  // crDone (G1 F1 fix): CR-only Done count, the correct trdCoveragePct denominator (format.js)
  // — kept separate from `done` (both-type) which stays the successRatePct population. A failed
  // read passes through as null (T-030 count() contract), never a fabricated 0.
  return {
    total, success: (done == null || fail == null) ? null : done - fail, fail, pending, postmortems, trdMissing, crDone,
  };
}

async function getData() {
  const Q = buildQueries((await getFieldMapping()).effective);
  const [ov, dl, tp, ql, hr, fl, cb] = await Promise.all([
    overview(Q), delivery(Q), throughput(Q), quality(Q), hours(Q), flow(Q), ccb(Q),
  ]);
  return { overview: ov, delivery: dl, throughput: tp, quality: ql, hours: hr, flow: fl, ccb: cb, generatedAt: new Date().toISOString() };
}

// ---- T-019 flagship gadget read resolvers ----
// Each flagship gadget gets ONE dedicated read-only resolver that returns just its tab's
// composite/list payload, reusing the SAME legacy per-tab compute getData() fans out (so the
// numbers match the global page). Unlike getData this computes a single tab, so one gadget on a
// dashboard does not trigger the whole fan-out. Scalar KPIs inside each gadget still come through
// the filter-aware getMetric registry seam (module/dateRange).
//
// T-028: the four module-dimensioned composites (Throughput/Quality/Hours/Flow) now thread the
// active global {module,dateRange} filter into buildQueries; Delivery and CCB remain org-wide
// (D-020). The filter arrives as req.payload.filters (matching the getMetric convention). An
// absent/null filter produces byte-identical org-wide output to the pre-T-028 behaviour (d).
// Injection is blocked at the buildQueries sinks (MODULES allowlist + isIsoDate/dateClause).
// All read-only: no Forge storage / Jira writes — they belong in READ.
async function gadgetTab(tabFn, filter = null) {
  const Q = buildQueries((await getFieldMapping()).effective, filter);
  return { ok: true, ...(await tabFn(Q)) };
}

// SLE flagship (T-019 Phase B): cycle-time percentiles + attainment vs a configurable target.
// Reuses the SAME resolved-issues-with-dates query the overview lead-time KPI uses
// (Q.overview.lead → created/resolutiondate), so the cycle-time figures stay consistent with the
// org-wide lead time. The target (days + confidence %) comes from the gadget's Edit config via
// the resolver payload; an empty/invalid payload falls back to the documented SLE_DEFAULT.
// Read-only: a search + pure compute, no Forge storage / Jira writes — so it lives in READ.
async function sle(Q, target) {
  const issues = await searchAll(Q.overview.lead.jql, Q.overview.lead.fields, Q.overview.lead.cap);
  return sleSummary(cycleTimeHistory(issues), target);
}

// Normalise the {targetDays,targetPct} payload to positive numbers, else the documented default.
function sleTarget(payload) {
  const p = payload || {};
  const pos = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return { targetDays: pos(p.targetDays, SLE_DEFAULT.targetDays), targetPct: pos(p.targetPct, SLE_DEFAULT.targetPct) };
}

// ---- Resolver inventory (T-021 admin-authz) ----
// READ resolvers are callable by any licensed user. MUTATING resolvers write app-global
// Forge storage or Jira config and are wrapped with adminOnly() — a non-admin caller is
// rejected with { ok:false, error:'forbidden' } and the handler never runs (no write).
//
// The guard lives HERE, at the wiring boundary — NEVER inside the service functions.
// The scheduled/trigger manifest handlers (automation.scheduledReconcile,
// snapshotservice.scheduledSnapshot, flowservice.scheduledAging/scheduledSla) call these
// same service functions directly, and saveFlowConfig() internally calls publishFlowConfig().
// Guarding at the resolver wiring leaves those server-to-server paths untouched; moving the
// check into the services would break daily automation and double-guard the internal publish.
const READ = {
  getData,
  getAutomation: async () => getAutomationData(),
  getFieldMapping: async () => getFieldMapping(),
  probeFieldMapping: async () => probeFieldMapping(),
  // T-041 P1: thread scope/dateWindow/thresholds from payload into the new opts format.
  // Legacy payload (only metricId+filters) falls through the backward-compat path in
  // metricservice.js (isNewFormat detection keeps the existing as-app behavior intact).
  getMetric: async (req) => getMetric(req.payload && req.payload.metricId, {
    filters: req.payload && req.payload.filters,
    scope: req.payload && req.payload.scope,
    dateWindow: req.payload && req.payload.dateWindow,
    thresholds: req.payload && req.payload.thresholds,
  }),
  listMetrics: async () => listMetrics(),
  getSnapshots: async (req) => getSnapshots(req.payload && req.payload.metricId),
  getIssues: async (req) => getIssues(req.payload),
  getGlobalFilter: async () => getGlobalFilter(),
  getFlowConfig: async () => getFlowConfig(),
  // T-019 flagship gadget composites (read-only; reuse the legacy per-tab compute).
  // T-028: Throughput/Quality/Hours/Flow are filter-scoped (D-020); Delivery/CCB are org-wide.
  // Filter key 'filters' matches the getMetric convention; absent filter → null → no-op (d).
  getDeliveryGadget: async () => gadgetTab(delivery),  // org-wide — not module-dimensioned (D-020)
  getThroughputGadget: async (req) => gadgetTab(throughput, (req?.payload?.filters) ?? null),
  getQualityGadget: async (req) => gadgetTab(quality, (req?.payload?.filters) ?? null),
  getHoursGadget: async (req) => gadgetTab(hours, (req?.payload?.filters) ?? null),
  getFlowGadget: async (req) => gadgetTab(flow, (req?.payload?.filters) ?? null),
  // org-wide — not module-dimensioned (D-020). T-045: CCB migrated into the main project as
  // Change Request/Post-Mortem issue types (project=CCB is archived); Q.ccb.* (queries.js)
  // targets the migrated location, so no resolver-level change was needed here.
  getCcbGadget: async () => gadgetTab(ccb),
  getSleGadget: async (req) => {
    const Q = buildQueries((await getFieldMapping()).effective);
    return { ok: true, ...(await sle(Q, sleTarget(req && req.payload))) };
  },
  // T-018: Abandoned-work governance report (read-only, D-016/T-021).
  // Returns the stored snapshot from the weekly scheduled executor (abandonedservice.js).
  // Empty snapshot → { ok:true, items:[], totalFlagged:0 } (null-honoring).
  getAbandonedWork: async () => getAbandonedWork(),
  // SP-3 (T-040 stage ①): read saved custom dashboards — open to all licensed users
  // (shared/org dashboards; the write path is adminOnly-gated in MUTATING below).
  getCustomDashboards: async () => getCustomDashboards(),
  // T-041 P1 Task 3: list Jira saved filters (asUser) for the KPI/Metric scope picker.
  // Open bucket (READ) — any licensed user needs to see filters they can use as a scope.
  // The write path for saving a filter is in Jira native (not in this app). READ-only.
  listJiraFilters: async () => listJiraFilters(),
  // T-042 P1 Stage 1: generic reporting engine. runReport reduces a saved report definition to a
  // scalar/series result computed AS THE INVOKING USER (permission-bounded, asUser). listFields
  // is the builder's field catalog (asApp metadata + scope-probe). Both non-mutating → READ.
  runReport: async (req) => runReport(req.payload && req.payload.reportDef),
  listFields: async () => listFields(),
};
const MUTATING = {
  reconcileNow: async () => runReconcile(),
  accessSweepNow: async (req) => runAccessSweep({ autoRetag: !!(req.payload && req.payload.autoRetag) }),
  saveFieldMapping: async (req) => saveFieldMapping(req.payload && req.payload.overrides),
  runSnapshotNow: async () => runSnapshot(),
  // T-053 follow-on: same on-demand pattern as runSnapshotNow/reconcileNow — adminOnly-gated
  // at the wiring loop below, runs the SAME runRollup() the daily scheduledDaily dispatch
  // calls (src/scheduleddispatch.js), so the platform-engineer can force the corpus
  // correction pass without waiting for the schedule.
  runRollupNow: async () => runRollup(),
  setGlobalFilter: async (req) => setGlobalFilter(req.payload && req.payload.filter),
  saveFlowConfig: async (req) => saveFlowConfig(req.payload && req.payload.overrides),
  publishFlowConfig: async () => publishFlowConfig(),
  // SP-3 (T-040 stage ①): admin-only custom-dashboard save (adminOnly guard applied at wiring).
  // Validates + persists { dashboards:[{id,name,gadgets:[{key,config}]}] } to storage:app.
  saveCustomDashboards: async (req) => saveCustomDashboards(req.payload && req.payload.dashboards),
};

const resolver = new Resolver();
// Wired resolver map (guard applied to mutating). Exported so the authz wiring is unit-tested.
export const resolvers = {};
for (const [name, fn] of Object.entries(READ)) {
  resolvers[name] = fn;
  resolver.define(name, fn);
}
for (const [name, fn] of Object.entries(MUTATING)) {
  resolvers[name] = adminOnly(fn);
  resolver.define(name, resolvers[name]);
}

export const handler = resolver.getDefinitions();

// ---- Rovo action: create child issues under a parent (human-gated by the agent's confirm step) ----
const TYPE_IDS = {
  epic: '10000', story: '10001', bug: '10004', spike: '10201',
  'tech debt': '10047', 'tech task': '10046', 'qa task': '10202',
  project: '10200', initiative: '10034',
};

export const createChildIssues = async (payload) => {
  const { parentKey, childIssueType, childTitles } = payload || {};
  const typeId = TYPE_IDS[String(childIssueType || '').trim().toLowerCase()];
  if (!typeId) return `Unknown issue type "${childIssueType}". Use: Epic, Story, Bug, Spike, Tech Debt, Tech Task, QA Task.`;
  const pres = await api.asApp().requestJira(route`/rest/api/3/issue/${parentKey}?fields=project`, { headers: { Accept: 'application/json' } });
  if (!pres.ok) return `Could not find parent ${parentKey}.`;
  const parent = await pres.json();
  const projectId = parent.fields.project.id;
  // Authorization: the create below runs as the APP (asApp), which carries elevated
  // permissions — so verify the INVOKING USER independently holds CREATE_ISSUES on the
  // target project before creating anything. The agent's human-confirm gate proves the
  // proposed titles were approved, NOT that the user is authorized to create in this
  // project; without this check the app identity would let a user create issues where they
  // personally cannot. asUser() mypermissions, project-scoped, fails CLOSED (any error or
  // missing user context → deny) — the same per-issue idiom used in prd.js/authz.js.
  // NOTE: relies on the invoking-user (asUser) context being present in the Rovo action
  // invocation; this MUST be runtime-verified at G4 before merge (see T-026 return).
  let mayCreate = false;
  try {
    const cres = await api.asUser().requestJira(
      route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=CREATE_ISSUES`,
      { headers: { Accept: 'application/json' } },
    );
    const cj = await cres.json().catch(() => null);
    mayCreate = !!(cj && cj.permissions && cj.permissions.CREATE_ISSUES && cj.permissions.CREATE_ISSUES.havePermission === true);
  } catch (e) {
    mayCreate = false;
  }
  if (!mayCreate) return `You do not have permission to create issues in ${parentKey}'s project.`;
  const titles = String(childTitles || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!titles.length) return 'No child titles were provided.';
  const created = [];
  for (const summary of titles) {
    const body = { fields: { project: { id: projectId }, issuetype: { id: typeId }, summary, parent: { key: parentKey } } };
    const r = await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
    });
    const j = await r.json();
    if (r.ok && j.key) created.push(j.key); else created.push(`(failed "${summary}")`);
  }
  const ok = created.filter((k) => !k.startsWith('(')).length;
  return `Created ${ok} ${childIssueType} issue(s) under ${parentKey}: ${created.join(', ')}`;
};
