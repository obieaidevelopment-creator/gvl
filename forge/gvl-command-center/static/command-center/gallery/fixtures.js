// eslint-disable-next-line import/no-relative-packages
import { band } from '../../../src/lib/registry.js'; // REAL pure banding fn (no @forge) — gallery-only

// Visual-gate gallery fixtures (spec §7). Representative payloads that mirror the REAL resolver /
// metric shapes so the actual components render without @forge/bridge. Each fixture matches the
// shape produced by the backend (forge/gvl-command-center/src/*), keyed by resolver / metric name.
//
// Data is illustrative UGVL-flavoured sample data — NOT live. It exists only so the redesigned
// components render populated states for the conformance screenshot. Null-honouring states (—,
// "no data") are still reachable by editing a fixture value to null; the defaults show the
// happy-path so the gate can compare hierarchy/spacing/colour against the mockup.

// --- recent ISO date helper (chart gadget filters snapshots to the last N days; static 2026-06
// literals would fall outside the default 30d window and render the empty state). ---
function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
function nowIso() {
  return new Date().toISOString();
}

// A downward lead-time trend (good — lower is better) over the last ~10 snapshots.
const leadTimeSeries = [9.1, 8.6, 8.8, 8.0, 7.7, 7.9, 7.2, 6.9, 6.6, 6.4].map((value, i, a) => ({
  date: isoDaysAgo((a.length - 1 - i) * 3),
  value,
}));

// On-time % history for the metric-tile sparkline (not date-filtered, but kept recent for realism).
const onTimeSeries = [82, 84, 83, 86, 85, 88, 87].map((value, i, a) => ({
  date: isoDaysAgo((a.length - 1 - i) * 4),
  value,
}));

// ---------------------------------------------------------------------------
// getMetric(metricId, filters) — { ok:true, ...def metadata, value, band, target, ... }
// (backend: src/metricservice.js getMetric; bands per src/lib/registry.js band()).
// ---------------------------------------------------------------------------
export const metrics = {
  'on-time-pct': {
    ok: true,
    id: 'on-time-pct',
    name: 'On-time delivery %',
    description: 'Share of Projects/Epics with a non-positive slip vs baseline.',
    category: 'delivery',
    unit: 'percent',
    valueShape: 'scalar',
    direction: 'higher',
    value: 87,
    band: 'amber', // 87 < good(90), >= amber(70)
    thresholds: { good: 90, amber: 70 },
    target: 90, // matches the pinned mock hero ("target 90%" → "3 pts below target")
    drilldownJql: 'project=UGVL AND issuetype in (Project,Epic) ORDER BY slip DESC',
    filters: {},
    generatedAt: nowIso(),
  },
  'soc2-coverage': {
    ok: true,
    id: 'soc2-coverage',
    name: 'SOC2 approval coverage',
    description: 'Of Done items requiring approval, the share that also record an Implemented By.',
    category: 'compliance',
    unit: 'percent',
    valueShape: 'scalar',
    direction: 'higher',
    value: 100,
    band: 'good',
    thresholds: { good: 95, amber: 80 },
    target: 100,
    drilldownJql: 'project=UGVL AND statusCategory=Done AND requiresApproval="Yes"',
    filters: {},
    generatedAt: nowIso(),
  },
  'ccb-open': {
    ok: true,
    id: 'ccb-open',
    name: 'Open CCB changes',
    description: 'Change-board items not yet Done.',
    category: 'compliance',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'lower',
    value: 4,
    band: 'good', // 4 <= good(5)
    thresholds: { good: 5, amber: 15 },
    target: null,
    drilldownJql: 'project=CCB AND statusCategory != Done ORDER BY created ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  'lead-time-median': {
    ok: true,
    id: 'lead-time-median',
    name: 'Median lead time',
    description: 'Median days from created to resolved, over resolved issues.',
    category: 'flow',
    unit: 'days',
    valueShape: 'scalar',
    direction: 'lower',
    value: 6.4,
    band: 'good', // 6.4 <= good(14)
    thresholds: { good: 14, amber: 30 },
    target: 21,
    drilldownJql: 'project=UGVL AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC',
    filters: {},
    generatedAt: nowIso(),
  },
  // T-048 Slice 1: Dev Manager top-strip "Throughput" KPI (existing DORA-v2 metric, T-044).
  'throughput-weekly': {
    ok: true,
    id: 'throughput-weekly',
    name: 'Throughput / week',
    description: 'Median number of standard issues resolved per ISO week.',
    category: 'flow',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'higher',
    value: 41,
    band: 'good',
    thresholds: { good: 10, amber: 5 },
    target: null,
    drilldownJql: 'project=UGVL AND statusCategory=Done AND issuetype in standardIssueTypes() AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC',
    filters: {},
    generatedAt: nowIso(),
  },
  // Series-shaped metric (Flow gadget consumes value as the aging-wip buckets).
  'aging-wip': {
    ok: true,
    id: 'aging-wip',
    name: 'Aging WIP',
    description: 'In-progress issues bucketed by age in current status (<7 / 7–14 / 14–30 / 30+ days).',
    category: 'flow',
    unit: 'count',
    valueShape: 'series',
    direction: null,
    value: [
      { bucket: '<7d', count: 9 },
      { bucket: '7–14d', count: 6 },
      { bucket: '14–30d', count: 4 },
      { bucket: '30d+', count: 3 },
    ],
    band: null,
    thresholds: null,
    target: null,
    drilldownJql: 'project=UGVL AND statusCategory="In Progress" ORDER BY statuscategorychangedate ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  // Remaining scalar registry ids so the console Metrics board populates every tile (SP-1).
  'delivered-pct': {
    ok: true,
    id: 'delivered-pct',
    name: 'Delivered %',
    description: 'Share of standard issues that are Done.',
    category: 'delivery',
    unit: 'percent',
    valueShape: 'scalar',
    direction: 'higher',
    value: 82,
    band: 'good', // 82 >= good(80)
    thresholds: { good: 80, amber: 50 },
    target: null,
    drilldownJql: 'project=UGVL AND issuetype in standardIssueTypes() ORDER BY statusCategory ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  'abandoned-s1-orphaned': {
    ok: true,
    id: 'abandoned-s1-orphaned',
    name: 'Orphaned work (unassigned + stale)',
    description: 'Open issues with no assignee, not updated in 30+ days.',
    category: 'flow',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'lower',
    value: 5,
    band: 'good', // 5 <= good(5)
    thresholds: { good: 5, amber: 20 },
    target: 0,
    drilldownJql: 'project=UGVL AND assignee is EMPTY AND statusCategory != Done ORDER BY updated ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  'abandoned-s3-aged-bug': {
    ok: true,
    id: 'abandoned-s3-aged-bug',
    name: 'Aged open bugs',
    description: 'Open bugs created 90+ days ago.',
    category: 'quality',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'lower',
    value: 8,
    band: 'amber', // 3 < 8 <= amber(10)
    thresholds: { good: 3, amber: 10 },
    target: 0,
    drilldownJql: 'project=UGVL AND issuetype = Bug AND statusCategory != Done ORDER BY created ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  'abandoned-s4-resolved-stuck': {
    ok: true,
    id: 'abandoned-s4-resolved-stuck',
    name: 'Stuck in Resolved',
    description: 'Issues in Resolved status for 30+ days without closing.',
    category: 'flow',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'lower',
    value: 3,
    band: 'amber', // 2 < 3 <= amber(8)
    thresholds: { good: 2, amber: 8 },
    target: 0,
    drilldownJql: 'project=UGVL AND status = Resolved ORDER BY statuscategorychangedate ASC',
    filters: {},
    generatedAt: nowIso(),
  },
  'abandoned-s6-stale-wip': {
    ok: true,
    id: 'abandoned-s6-stale-wip',
    name: 'Stale aging WIP',
    description: 'In-Progress issues not progressed in 30+ days.',
    category: 'flow',
    unit: 'count',
    valueShape: 'scalar',
    direction: 'lower',
    value: 5,
    band: 'good', // 5 <= good(5)
    thresholds: { good: 5, amber: 15 },
    target: 0,
    drilldownJql: 'project=UGVL AND statusCategory="In Progress" ORDER BY statuscategorychangedate ASC',
    filters: {},
    generatedAt: nowIso(),
  },
};

// ---------------------------------------------------------------------------
// getSnapshots(metricId) — { ok:true, metricId, name, unit, ..., points:[{date,value}], count }
// (backend: src/snapshotservice.js getSnapshots). Points date-filtered by the chart gadget.
// ---------------------------------------------------------------------------
export const snapshots = {
  'lead-time-median': {
    ok: true,
    metricId: 'lead-time-median',
    name: 'Median lead time',
    unit: 'days',
    direction: 'lower',
    thresholds: { good: 14, amber: 30 },
    target: 21,
    points: leadTimeSeries,
    count: leadTimeSeries.length,
  },
  'on-time-pct': {
    ok: true,
    metricId: 'on-time-pct',
    name: 'On-time delivery %',
    unit: 'percent',
    direction: 'higher',
    thresholds: { good: 90, amber: 70 },
    target: 90, // keep in step with the metric fixture / mock (target 90%)
    points: onTimeSeries,
    count: onTimeSeries.length,
  },
};

// ---------------------------------------------------------------------------
// Flagship composite resolvers (useResolver → { ok:true, ... }).
// Shapes mirror the per-tab compute fns in backend src/index.js.
// ---------------------------------------------------------------------------
export const composites = {
  // delivery() — src/index.js. atRisk rows: {key,summary,slip,module}.
  getDeliveryGadget: {
    ok: true,
    slipMedian: 3.2,
    slipped: 5,
    onTime: 37,
    slipN: 42,
    onTimePct: 87,
    atRisk: [
      { key: 'UGVL-2483', summary: 'Improve CVI batch export', slip: 6, module: 'CVI' },
      { key: 'UGVL-2440', summary: 'EIA renewal automation', slip: 4, module: 'EIA' },
      { key: 'UGVL-2511', summary: 'MVL label sync', slip: 3, module: 'MVL' },
      { key: 'UGVL-2498', summary: 'PTF audit trail', slip: 2, module: 'PTF' },
      { key: 'UGVL-2467', summary: 'VFD archive job', slip: 1, module: 'VFD' },
    ],
  },

  // throughput() — byYear:[{year,created,resolved}], spByModule:[{module,sp,done}].
  getThroughputGadget: {
    ok: true,
    byYear: [
      { year: '2022', created: 180, resolved: 172 },
      { year: '2023', created: 214, resolved: 205 },
      { year: '2024', created: 238, resolved: 236 },
      { year: '2025', created: 261, resolved: 248 },
      { year: '2026', created: 143, resolved: 138 },
    ],
    spByModule: [
      { module: 'CVI', sp: 320, done: 290 },
      { module: 'EIA', sp: 250, done: 205 },
      { module: 'MVL', sp: 190, done: 160 },
      { module: 'PTF', sp: 140, done: 120 },
      { module: 'VFD', sp: 90, done: 72 },
    ],
  },

  // quality() — defectByModule:[{module,bugs,total,pct}], approval:{yes,no,humanValidated}, soc2Gaps:[{key,summary,module}].
  getQualityGadget: {
    ok: true,
    defectByModule: [
      { module: 'CVI', bugs: 18, total: 120, pct: 15 },
      { module: 'EIA', bugs: 12, total: 96, pct: 13 },
      { module: 'MVL', bugs: 9, total: 82, pct: 11 },
      { module: 'PTF', bugs: 5, total: 60, pct: 8 },
      { module: 'VFD', bugs: 3, total: 44, pct: 7 },
    ],
    approval: { yes: 214, no: 6, humanValidated: 188 },
    soc2Gaps: [
      { key: 'UGVL-2390', summary: 'Add TRD to release CVI-14', module: 'CVI' },
      { key: 'UGVL-2412', summary: 'Approval record missing on EIA hotfix', module: 'EIA' },
    ],
  },

  // hours() — devTotal, qaTotal, byPerson:[{name,dev,qa}].
  getHoursGadget: {
    ok: true,
    devTotal: 1284,
    qaTotal: 612,
    byPerson: [
      { name: 'A. Rivera', dev: 168, qa: 22 },
      { name: 'B. Chen', dev: 142, qa: 18 },
      { name: 'C. Okonkwo', dev: 120, qa: 40 },
      { name: 'D. Alvarez', dev: 96, qa: 88 },
      { name: 'E. Novak', dev: 74, qa: 110 },
      { name: 'F. Haddad', dev: 60, qa: 96 },
    ],
  },

  // flow() — statusDist:[{name,value}].
  getFlowGadget: {
    ok: true,
    statusDist: [
      { name: 'To Do', value: 46 },
      { name: 'In Progress', value: 22 },
      { name: 'Done', value: 318 },
    ],
  },

  // ccb() — total, success(=done-fail), fail, pending, postmortems, trdMissing.
  getCcbGadget: {
    ok: true,
    total: 58,
    success: 47,
    fail: 3,
    pending: 8,
    postmortems: 5,
    trdMissing: 2,
  },

  // sle() → sleSummary(): n, targetDays, targetPct, p50, p85, p95, commitmentDays, attainmentPct, met.
  getSleGadget: {
    ok: true,
    n: 214,
    targetDays: 14,
    targetPct: 85,
    p50: 6,
    p85: 13,
    p95: 24,
    commitmentDays: 13,
    attainmentPct: 88.3,
    met: true,
  },
};

// ---------------------------------------------------------------------------
// getData() — the org-wide overview fan-out. BARE object (no ok wrapper) — matches
// backend src/index.js getData(). The redesigned HomeView may read this and/or the
// per-metric registry seam; both paths are fixtured so whichever it lands on renders.
// ---------------------------------------------------------------------------
export const getData = {
  overview: {
    soc2Pct: 100,
    soc2Num: 214,
    soc2Den: 214,
    soc2Gaps: 0,
    deliveredPct: 82.4,
    done: 318,
    total: 386,
    leadMedian: 6.4,
    resolved180: 231,
    ccbOpen: 4,
  },
  delivery: composites.getDeliveryGadget,
  throughput: composites.getThroughputGadget,
  quality: composites.getQualityGadget,
  hours: composites.getHoursGadget,
  flow: composites.getFlowGadget,
  ccb: composites.getCcbGadget,
  generatedAt: nowIso(),
};

// ---------------------------------------------------------------------------
// getIssues(payload) — { ok:true, issues:[{key,summary,status:{name,category},assignee,priority,issuetype}], total }
// (backend: src/issueservice.js getIssues).
// ---------------------------------------------------------------------------
export const issues = {
  ok: true,
  total: 14,
  issues: [
    { key: 'UGVL-2483', summary: 'Improve CVI batch export', status: { name: 'In Progress', category: 'indeterminate' }, assignee: 'A. Rivera', priority: 'High', issuetype: 'Bug' },
    { key: 'UGVL-2477', summary: 'EIA renewal reminder job', status: { name: 'In Review', category: 'indeterminate' }, assignee: 'B. Chen', priority: 'Medium', issuetype: 'Story' },
    { key: 'UGVL-2465', summary: 'MVL label template refresh', status: { name: 'To Do', category: 'new' }, assignee: null, priority: 'Medium', issuetype: 'Task' },
    { key: 'UGVL-2451', summary: 'PTF signature audit trail', status: { name: 'In Progress', category: 'indeterminate' }, assignee: 'C. Okonkwo', priority: 'High', issuetype: 'Task' },
    { key: 'UGVL-2438', summary: 'VFD archive retention policy', status: { name: 'Done', category: 'done' }, assignee: 'D. Alvarez', priority: 'Low', issuetype: 'Task' },
  ],
};

// ---------------------------------------------------------------------------
// getGlobalFilter() — { ok:true, filter:{module,dateRange} }. Org-wide default (no active
// filter) so gadgets forward `undefined` (toFilters) and render their org-wide state.
// ---------------------------------------------------------------------------
export const globalFilter = { ok: true, filter: { module: null, dateRange: null } };

// ---------------------------------------------------------------------------
// listMetrics() — BARE ARRAY (no envelope). Mirrors src/lib/registry.js listMetrics().
// ---------------------------------------------------------------------------
export const listMetrics = [
  { id: 'lead-time-median', name: 'Median lead time', description: 'Median days from created to resolved, over resolved issues.', category: 'flow', unit: 'days', valueShape: 'scalar' },
  { id: 'on-time-pct', name: 'On-time delivery %', description: 'Share of Projects/Epics with a non-positive slip vs baseline.', category: 'delivery', unit: 'percent', valueShape: 'scalar' },
  { id: 'aging-wip', name: 'Aging WIP', description: 'In-progress issues bucketed by age in current status (<7 / 7–14 / 14–30 / 30+ days).', category: 'flow', unit: 'count', valueShape: 'series' },
  { id: 'soc2-coverage', name: 'SOC2 approval coverage', description: 'Of Done items requiring approval, the share that also record an Implemented By.', category: 'compliance', unit: 'percent', valueShape: 'scalar' },
  { id: 'delivered-pct', name: 'Delivered %', description: 'Share of standard issues that are Done.', category: 'delivery', unit: 'percent', valueShape: 'scalar' },
  { id: 'ccb-open', name: 'Open CCB changes', description: 'Change-board items not yet Done.', category: 'compliance', unit: 'count', valueShape: 'scalar' },
  { id: 'abandoned-s1-orphaned', name: 'Orphaned work (unassigned + stale)', description: 'Open issues with no assignee, not updated in 30+ days.', category: 'flow', unit: 'count', valueShape: 'scalar' },
  { id: 'abandoned-s3-aged-bug', name: 'Aged open bugs', description: 'Open bugs created 90+ days ago.', category: 'quality', unit: 'count', valueShape: 'scalar' },
  { id: 'abandoned-s4-resolved-stuck', name: 'Stuck in Resolved', description: 'Issues in Resolved status for 30+ days without closing.', category: 'flow', unit: 'count', valueShape: 'scalar' },
  { id: 'abandoned-s6-stale-wip', name: 'Stale aging WIP', description: 'In-Progress issues not progressed in 30+ days.', category: 'flow', unit: 'count', valueShape: 'scalar' },
];

// ---------------------------------------------------------------------------
// getAutomation() — { boards:[{key,summary,hasBoard,boardId}], log:[{automation,action,target,ts}] }
// BARE object (OperationsView checks `r && !r.error`). Mirrors src/automation.js getAutomationData().
// ---------------------------------------------------------------------------
export const automation = {
  boards: [
    { key: 'UGVL-1201', summary: 'CVI Platform', hasBoard: true, boardId: 142 },
    { key: 'UGVL-1188', summary: 'EIA Renewals', hasBoard: true, boardId: 143 },
    { key: 'UGVL-1176', summary: 'MVL Labelling', hasBoard: true, boardId: 144 },
    { key: 'UGVL-1150', summary: 'PTF Compliance', hasBoard: false, boardId: null },
  ],
  log: [
    { automation: 'auto-board', action: 'created board', target: '#144 (MVL Labelling)', ts: nowIso() },
    { automation: 'projectId-stamp', action: 'stamped projectID on', target: 'UGVL-2483', ts: isoDaysAgo(1) + 'T09:14:00.000Z' },
    { automation: 'access-sweep', action: 'retagged access group on', target: 'UGVL-2390', ts: isoDaysAgo(2) + 'T02:00:00.000Z' },
  ],
};

// ---------------------------------------------------------------------------
// T-048 Slice 1: per-module on-time-pct override for the Dev Manager "Delivery health" RAG
// ring (5 module-scoped getMetric calls). value/band only — the mock merges these over the
// base 'on-time-pct' fixture so drilldownJql/target/etc. stay consistent. 2 good/2 amber/1
// bad matches the pinned mockup's worked example ("2 On Track · 2 At Risk · 1 Behind").
// ---------------------------------------------------------------------------
export const onTimeByModule = {
  CVI: { value: 96, band: 'good' },
  EIA: { value: 94, band: 'good' },
  MVL: { value: 80, band: 'amber' },
  PTF: { value: 74, band: 'amber' },
  VFD: { value: 42, band: 'bad' },
};

// ---------------------------------------------------------------------------
// getAbandonedWork() — { ok:true, ...snapshot }. TWO consumers: the console's bare hook
// (AbandonedView) AND the gadget's ok-gated useResolver — so ok:true is required.
// Mirrors src/abandonedservice.js getAbandonedWork() / detector item shape.
// ---------------------------------------------------------------------------
export const abandoned = {
  ok: true,
  generatedAt: nowIso(),
  totalFlagged: 12,
  scenarioCounts: { S1: 5, S2: 1, S3: 2, S4: 3, S5: 1, S6: 0 },
  thresholds: { s1StaleThreshold: 30, s3BugAgeThreshold: 90, s4ResolvedThreshold: 30, s6AgingWipThreshold: 30 },
  items: [
    {
      key: 'UGVL-2101', summary: 'Legacy CVI import shim', scenarios: ['S1'],
      derivedOwner: { accountId: 'lead-cvi', rung: 2 }, module: 'CVI', issuetype: 'Task', status: 'To Do', updatedAge: 47,
    },
    {
      key: 'UGVL-2044', summary: 'EIA form validation edge case', scenarios: ['S3'],
      derivedOwner: { accountId: 'triage-queue', rung: 3 }, module: 'EIA', issuetype: 'Bug', status: 'Open', updatedAge: 118,
    },
    {
      key: 'UGVL-1998', summary: 'PTF export never closed', scenarios: ['S4', 'S5'],
      derivedOwner: { accountId: null, rung: null }, module: 'PTF', issuetype: 'Task', status: 'Resolved', updatedAge: 63,
    },
    {
      key: 'UGVL-1970', summary: 'Orphaned MVL migration subtask', scenarios: ['S1', 'S2'],
      derivedOwner: { accountId: 'gov-desk', rung: 4 }, module: 'MVL', issuetype: 'Sub-task', status: 'In Progress', updatedAge: 51,
    },
  ],
};

// ---------------------------------------------------------------------------
// setGlobalFilter(payload) — write path, returns { ok:true } (Controller gadget).
// ---------------------------------------------------------------------------
export const setGlobalFilter = { ok: true };

// ---------------------------------------------------------------------------
// listJiraFilters() — { ok:true, filters:[{id,name}] }
// T-041 P1 Task 3: backs the saved-filter picker in MetricTileEdit.
// ---------------------------------------------------------------------------
export const listJiraFilters = {
  ok: true,
  filters: [
    { id: '1001', name: 'CVI — Open items' },
    { id: '1002', name: 'All SOC2 approvals' },
    { id: '1003', name: 'EIA Renewals in progress' },
  ],
};

// ---------------------------------------------------------------------------
// getCustomDashboards() — SP-3 (T-040 stage ①). { ok:true, dashboards:[…] }.
// Seeds ≥1 saved dashboard so CustomDashboardsView renders a populated state in the
// visual gate. Key vocabulary matches gadgetCatalog.js gvl-prefixed keys.
// ---------------------------------------------------------------------------
export const getCustomDashboards = {
  ok: true,
  dashboards: [
    {
      id: 'gallery-sample-1',
      name: 'Sprint Overview',
      gadgets: [
        { key: 'gvl-delivery', config: {} },
        { key: 'gvl-throughput', config: {} },
      ],
    },
    {
      id: 'gallery-sample-2',
      name: 'Quality & SOC2',
      gadgets: [
        { key: 'gvl-quality', config: {} },
        {
          key: 'gvl-metric-tile',
          config: { metricId: 'soc2-coverage', title: 'SOC2 coverage', sparkline: false },
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// T-042 P1 Stage 2 — the generic Report gadget. runReport(reportDef) returns a scalar or
// series envelope keyed on the dimension count (0 → scalar, ≥1 → field-kind series); listFields
// returns the field catalog for the builder's Measure/Group-by pickers. Representative sample
// data so ReportView (KPI + chart) and ReportBuilder render populated in the visual gate.
// ---------------------------------------------------------------------------
export function runReport(reportDef) {
  const rd = reportDef || {};
  const dims = Array.isArray(rd.dimensions) ? rd.dimensions : [];
  const th = rd.thresholds || null;
  // Band via the REAL registry band() so a thresholds-carrying reportDef renders a coloured KPI /
  // series exactly as the shipped aggregate does (T-042 Fix 1 — colour-thresholds → band). A null
  // value is never banded (honest no-data).
  const bandOf = (v) => (th && v != null ? band(v, th, th.direction) : null);
  const base = { ok: true, viz: rd.viz || null, thresholds: th, target: rd.target ?? null };
  if (dims.length === 0) {
    const value = 128;
    return {
      ...base, shape: 'scalar', data: { value, band: bandOf(value) },
      meta: { count: value, truncated: false },
    };
  }
  // T-042 P1c — 2-dim field×field matrix. Mirrors the real aggregate() matrix contract EXACTLY
  // ({ shape:'matrix', data:[{row,col,value}], rowOrder, colOrder, truncated }) so the visual gate
  // exercises ReportView's pivot + stacked-bar over the SAME shape production emits. Representative
  // assignee×status count grid (a 0 cell proves zeros render); dense rowOrder×colOrder.
  const bothField = dims.length >= 2 && dims.every((d) => d && d.kind === 'field');
  if (bothField) {
    const rowOrder = ['Alice Chen', 'Bob Ng', 'Carol Diaz'];
    const colOrder = ['To Do', 'In Progress', 'Done'];
    const grid = {
      'Alice Chen': { 'To Do': 4, 'In Progress': 3, Done: 9 },
      'Bob Ng': { 'To Do': 2, 'In Progress': 5, Done: 6 },
      'Carol Diaz': { 'To Do': 1, 'In Progress': 0, Done: 7 },
    };
    const data = [];
    for (const r of rowOrder) for (const c of colOrder) data.push({ row: r, col: c, value: grid[r][c] });
    return { ...base, shape: 'matrix', data, rowOrder, colOrder, truncated: false, meta: { count: 37, truncated: false } };
  }
  return {
    ...base, shape: 'series',
    data: [
      { label: 'Story', value: 52, band: bandOf(52) },
      { label: 'Task', value: 41, band: bandOf(41) },
      { label: 'Bug', value: 34, band: bandOf(34) },
      { label: 'Spike', value: 8, band: bandOf(8) },
    ],
    meta: { count: 135, truncated: false },
  };
}

export const listFields = {
  ok: true,
  fields: [
    { id: 'story_points', name: 'Story Points', type: 'number', aggregatable: true },
    { id: 'issuetype', name: 'Issue Type', type: 'issuetype', aggregatable: false },
    { id: 'priority', name: 'Priority', type: 'priority', aggregatable: false },
    { id: 'assignee', name: 'Assignee', type: 'user', aggregatable: false },
  ],
};
