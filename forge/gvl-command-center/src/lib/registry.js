// The Metric Registry — every metric defined ONCE (the keystone). Pure: no @forge/*.
// Each entry's jql/searchFields/compute/drilldownJql are functions of (filters, fieldMap)
// (or (issues, fieldMap, ctx) for compute), so one definition serves sandbox and prod —
// only the field map differs. The runtime executor is src/metricservice.js.
import { customfieldKey, cfJql } from './fieldmap';
import { MODULES, isIsoDate } from './filters';
import { leadTimeStats } from './metrics/leadtime';
import { deliverySlip } from './metrics/delivery';
import { agingWip } from './metrics/aging';
import { abandonedJql } from './abandoned';
import { DEFAULTS as ABANDONED_DEFAULTS } from './abandonedconfig';
import { throughputWeeklyStats } from './metrics/throughputweekly';

export const CATEGORIES = ['flow', 'quality', 'compliance', 'people', 'delivery'];
export const UNITS = ['days', 'hours', 'percent', 'count', 'ratio'];
export const KINDS = ['search', 'count', 'ratio'];

// Scope a metric's JQL by the dashboard global module filter. Returns '' when no module is
// selected or when the supplied module is not in the MODULES allowlist (which neutralises
// injection regardless of caller — this is the authoritative guard on the read path;
// filterservice.validateFilter runs only on the write path). ONLY the two module-dimensioned
// metrics (lead-time-median, on-time-pct) call this; the other four are org-/cross-project
// and intentionally ignore the filter.
export function moduleClause(f, m) {
  const mod = f && f.module;
  if (!mod || !MODULES.includes(mod)) return '';
  return ` AND ${cfJql(m.customFields.module)} = "${mod}"`;
}

// Scope a date-dimensioned metric's JQL by the dashboard global date window (T-010). `dateField`
// is the metric's OWN declared JQL date field (e.g. 'resolutiondate'); metrics that declare none
// pass nothing here and are never windowed. Returns '' when there is no window, the stored shape
// is stale (the old "last N days" number), or EITHER bound fails strict ISO validation — the last
// case NEUTRALISES date injection regardless of caller (this is the authoritative guard on the
// read path; filterservice.validateFilter runs only on the write path). Bounds are INCLUSIVE: the
// start is >= "YYYY-MM-DD" (00:00) and the end carries an explicit " 23:59" so the whole end day
// is included (a bare "<= YYYY-MM-DD" resolves to 00:00 and would drop that day's issues). The
// 23:59 literal is OURS, appended only after both bounds pass isIsoDate, so the clause stays
// injection-safe (the validated value can contain no quote to break out of).
export function dateClause(f, dateField) {
  if (!dateField) return '';
  const dr = f && f.dateRange;
  if (!dr || typeof dr !== 'object') return '';
  const { start, end } = dr;
  if (!isIsoDate(start) || !isIsoDate(end)) return '';
  if (start > end) return ''; // contradictory window — match the write-path/UI invariant (ISO compare is correct for YYYY-MM-DD)
  return ` AND ${dateField} >= "${start}" AND ${dateField} <= "${end} 23:59"`;
}

// Entries are pushed by the metric-group modules below (Tasks 2–3).
export const REGISTRY = [];

REGISTRY.push(
  {
    id: 'lead-time-median',
    name: 'Median lead time',
    description: 'Median days from created to resolved, over resolved issues.',
    category: 'flow', unit: 'days', kind: 'search', direction: 'lower',
    // Date-dimensioned: windows on resolutiondate (lead time over issues RESOLVED in the period).
    dateField: 'resolutiondate',
    jql: (f, m) => `project=${m.projects.main} AND resolutiondate is not EMPTY${moduleClause(f, m)}${dateClause(f, 'resolutiondate')}`,
    searchFields: () => ['created', 'resolutiondate'],
    cap: 1200,
    compute: (issues) => leadTimeStats(issues).median,
    thresholds: { good: 14, amber: 30 }, target: 21,
    dimensions: ['module', 'date'],
    // Drilldown matches the tile population: thread the SAME validated sinks as jql (moduleClause
    // = MODULES allowlist, dateClause = isIsoDate) BEFORE the ORDER BY. Unfiltered -> both '' (unchanged).
    drilldownJql: (f, m) => `project=${m.projects.main} AND resolutiondate is not EMPTY${moduleClause(f, m)}${dateClause(f, 'resolutiondate')} ORDER BY resolutiondate DESC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'on-time-pct',
    name: 'On-time delivery %',
    description: 'Share of Projects/Epics with a non-positive slip vs baseline.',
    category: 'delivery', unit: 'percent', kind: 'search', direction: 'higher',
    // Date-dimensioned: windows on resolutiondate (delivery slip over items DELIVERED in the period).
    dateField: 'resolutiondate',
    jql: (f, m) => `project=${m.projects.main} AND issuetype in (Project,Epic) AND ${cfJql(m.customFields.slip)} is not EMPTY${moduleClause(f, m)}${dateClause(f, 'resolutiondate')}`,
    searchFields: (m) => [customfieldKey(m.customFields.slip), customfieldKey(m.customFields.module), 'summary'],
    cap: 200,
    compute: (issues, m) => deliverySlip(issues, {
      slip: customfieldKey(m.customFields.slip),
      module: customfieldKey(m.customFields.module),
    }).onTimePct,
    thresholds: { good: 90, amber: 70 }, target: 95,
    dimensions: ['module', 'date'],
    // Drilldown matches the tile population: same validated sinks as jql, before the ORDER BY.
    drilldownJql: (f, m) => `project=${m.projects.main} AND issuetype in (Project,Epic) AND ${cfJql(m.customFields.slip)} > 0${moduleClause(f, m)}${dateClause(f, 'resolutiondate')} ORDER BY ${cfJql(m.customFields.slip)} DESC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'aging-wip',
    name: 'Aging WIP',
    description: 'In-progress issues bucketed by age in current status (<7 / 7–14 / 14–30 / 30+ days).',
    category: 'flow', unit: 'count', kind: 'search', direction: null,
    jql: (f, m) => `project=${m.projects.main} AND statusCategory="In Progress" AND issuetype in standardIssueTypes()`,
    searchFields: () => ['statuscategorychangedate'],
    cap: 2000,
    compute: (issues, m, ctx) => agingWip(issues, ctx.nowMs),
    thresholds: null, target: null,
    dimensions: [],
    drilldownJql: (f, m) => `project=${m.projects.main} AND statusCategory="In Progress" AND issuetype in standardIssueTypes() ORDER BY statuscategorychangedate ASC`,
    trend: 'none', valueShape: 'series',
  },
);

REGISTRY.push(
  {
    id: 'soc2-coverage',
    name: 'SOC2 approval coverage',
    description: 'Of Done items requiring approval, the share that also record an Implemented By.',
    category: 'compliance', unit: 'percent', kind: 'ratio', direction: 'higher',
    numeratorJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND ${cfJql(m.customFields.reqAppr)}="Yes" AND ${cfJql(m.customFields.implBy)} is not EMPTY`,
    denominatorJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND ${cfJql(m.customFields.reqAppr)}="Yes"`,
    thresholds: { good: 95, amber: 80 }, target: 100,
    dimensions: [],
    drilldownJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND ${cfJql(m.customFields.reqAppr)}="Yes" AND ${cfJql(m.customFields.implBy)} is EMPTY`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'delivered-pct',
    name: 'Delivered %',
    description: 'Share of standard issues that are Done.',
    category: 'delivery', unit: 'percent', kind: 'ratio', direction: 'higher',
    numeratorJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND issuetype in standardIssueTypes()`,
    denominatorJql: (f, m) => `project=${m.projects.main} AND issuetype in standardIssueTypes()`,
    thresholds: { good: 80, amber: 50 }, target: null,
    dimensions: [],
    drilldownJql: (f, m) => `project=${m.projects.main} AND issuetype in standardIssueTypes() ORDER BY statusCategory ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'ccb-open',
    name: 'Open CCB changes',
    description: 'Change-board items not yet Done.',
    category: 'compliance', unit: 'count', kind: 'count', direction: 'lower',
    // T-045: CCB migrated into m.projects.ccb (== main post-migration) as "Change
    // Request"/"Post-Mortem" issue types; project=CCB alone is now archived/false-zero.
    // Types are named literals, never ids — sandbox/prod issuetype ids differ.
    jql: (f, m) => `project=${m.projects.ccb} AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done`,
    thresholds: { good: 5, amber: 15 }, target: null,
    dimensions: [],
    drilldownJql: (f, m) => `project=${m.projects.ccb} AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done ORDER BY created ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
);

// ------- Abandoned-work governance metrics (T-018) -------
// S1/S3/S4/S6 are JQL-expressible and registered as count-kind metrics for tile displays.
// S2 (closed-parent/open-child) and S5 (deactivated owner) require Forge-side enrichment
// (hierarchy walk / user API) — they are NOT in the registry as count metrics; they are
// detected only by the scheduled executor in src/abandonedservice.js and returned via
// getAbandonedWork. The executor snapshot for all 6 signals is the authoritative source.
//
// Thresholds: the registry entries close over ABANDONED_DEFAULTS (config-tunable at the
// executor level via storage:app; defaults 30/90/30/30d per D-019). The JQL is a
// "current snapshot approximation" — the executor uses the actual configured thresholds.
//
// Direction: lower-is-better (fewer abandoned items is good). Thresholds are example bands;
// tuned by the platform-engineer after baselining on real data (D-019).

REGISTRY.push(
  {
    id: 'abandoned-s1-orphaned',
    name: 'Orphaned work (unassigned + stale)',
    description: `Open issues with no assignee, not updated in ${ABANDONED_DEFAULTS.s1StaleThreshold}+ days.`,
    category: 'flow', unit: 'count', kind: 'count', direction: 'lower',
    jql: (f, m) => abandonedJql('S1', ABANDONED_DEFAULTS, m),
    thresholds: { good: 5, amber: 20 }, target: 0,
    dimensions: [],
    drilldownJql: (f, m) => `${abandonedJql('S1', ABANDONED_DEFAULTS, m)} ORDER BY updated ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'abandoned-s3-aged-bug',
    name: 'Aged open bugs',
    description: `Open bugs created ${ABANDONED_DEFAULTS.s3BugAgeThreshold}+ days ago.`,
    category: 'quality', unit: 'count', kind: 'count', direction: 'lower',
    jql: (f, m) => abandonedJql('S3', ABANDONED_DEFAULTS, m),
    thresholds: { good: 3, amber: 10 }, target: 0,
    dimensions: [],
    drilldownJql: (f, m) => `${abandonedJql('S3', ABANDONED_DEFAULTS, m)} ORDER BY created ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'abandoned-s4-resolved-stuck',
    name: 'Stuck in Resolved',
    description: `Issues in Resolved status for ${ABANDONED_DEFAULTS.s4ResolvedThreshold}+ days without closing.`,
    category: 'flow', unit: 'count', kind: 'count', direction: 'lower',
    jql: (f, m) => abandonedJql('S4', ABANDONED_DEFAULTS, m),
    thresholds: { good: 2, amber: 8 }, target: 0,
    dimensions: [],
    drilldownJql: (f, m) => `${abandonedJql('S4', ABANDONED_DEFAULTS, m)} ORDER BY statuscategorychangedate ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'abandoned-s6-stale-wip',
    name: 'Stale aging WIP',
    description: `In-Progress issues not progressed in ${ABANDONED_DEFAULTS.s6AgingWipThreshold}+ days.`,
    category: 'flow', unit: 'count', kind: 'count', direction: 'lower',
    jql: (f, m) => abandonedJql('S6', ABANDONED_DEFAULTS, m),
    thresholds: { good: 5, amber: 15 }, target: 0,
    dimensions: [],
    drilldownJql: (f, m) => `${abandonedJql('S6', ABANDONED_DEFAULTS, m)} ORDER BY statuscategorychangedate ASC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
);

// ------- T-044 DORA v2 metrics (change-failure-rate, mttr-bug, throughput-weekly) -------
// Additive: new REGISTRY.push entries + one compute lib (throughputweekly.js).
// No new manifest module/resource/resolver/scope — read:jira-work covers all JQL.
// T-027/T-029/T-030 honest-empty contract: every compute returns null for an empty or failed
// population so band(null) renders "—"/neutral, never a fabricated 0 or false GREEN/RED.
//
// Proxy caveats baked into name/description per E-DORA-3 (design doc):
//   change-failure-rate — rework proxy (reopened issues), not a true change-failure signal
//   mttr-bug — Bug create→resolve interval, not a true mean-time-to-restore
// Labels propagate to the DORA dashboard tile titles in the next slice (roledashboards.js).

REGISTRY.push(
  {
    id: 'change-failure-rate',
    name: 'Change Failure Rate (rework proxy)',
    description: 'Share of delivered issues in the last 90 days that were reopened from Done. A rework proxy — not a true change-failure signal.',
    category: 'quality', unit: 'percent', kind: 'ratio', direction: 'lower',
    // CFR is a ratio — numerator/denominator each use approxCount, no compute fn.
    // Rolling 90-day window is baked into the JQL literals (not date-windowed via dateField):
    // the "delivered in the window" denominator is the natural reference period.
    // Numerator: reopened-from-Done ("status CHANGED FROM "Done" AFTER -90d").
    // Live-verified: the old "Resolved → In Progress" clause returned 0 while the Done clause
    // returned 3 real reopens (≈1.3% CFR vs denominator 223) — the previous clause was a false-zero.
    numeratorJql: (f, m) => `project=${m.projects.main} AND status CHANGED FROM "Done" AFTER -90d`,
    denominatorJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND resolutiondate >= -90d`,
    thresholds: { good: 5, amber: 15 }, target: null,
    dimensions: [],
    drilldownJql: (f, m) => `project=${m.projects.main} AND status CHANGED FROM "Done" AFTER -90d ORDER BY updated DESC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'mttr-bug',
    name: 'MTTR (Bug create→resolve)',
    description: 'Median days from created to resolved for Done bugs. A Bug create→resolve proxy — not a true mean-time-to-restore signal.',
    category: 'quality', unit: 'days', kind: 'search', direction: 'lower',
    // Date-dimensioned: windows on resolutiondate (bugs resolved in the period).
    // Mirrors lead-time-median: same compute lib (leadTimeStats), same date-window contract.
    dateField: 'resolutiondate',
    jql: (f, m) => `project=${m.projects.main} AND issuetype=Bug AND statusCategory=Done AND resolutiondate is not EMPTY${dateClause(f, 'resolutiondate')}`,
    searchFields: () => ['created', 'resolutiondate'],
    cap: 1000,
    compute: (issues) => leadTimeStats(issues).median,
    thresholds: { good: 7, amber: 21 }, target: 14,
    dimensions: ['date'],
    drilldownJql: (f, m) => `project=${m.projects.main} AND issuetype=Bug AND statusCategory=Done AND resolutiondate is not EMPTY${dateClause(f, 'resolutiondate')} ORDER BY resolutiondate DESC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
  {
    id: 'throughput-weekly',
    name: 'Throughput / week',
    description: 'Median number of standard issues resolved per ISO week.',
    category: 'flow', unit: 'count', kind: 'search', direction: 'higher',
    // Date-dimensioned: windows on resolutiondate (issues resolved in the period).
    dateField: 'resolutiondate',
    jql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND issuetype in standardIssueTypes() AND resolutiondate is not EMPTY${dateClause(f, 'resolutiondate')}`,
    searchFields: () => ['resolutiondate'],
    cap: 2000,
    // Empty population: throughputWeeklyStats([]).median === null → honest-empty (T-027/030).
    compute: (issues) => throughputWeeklyStats(issues).median,
    thresholds: { good: 10, amber: 5 }, target: null,
    dimensions: ['date'],
    drilldownJql: (f, m) => `project=${m.projects.main} AND statusCategory=Done AND issuetype in standardIssueTypes() AND resolutiondate is not EMPTY${dateClause(f, 'resolutiondate')} ORDER BY resolutiondate DESC`,
    trend: 'snapshot', valueShape: 'scalar',
  },
);

export function listMetrics() {
  return REGISTRY.map((e) => ({
    id: e.id, name: e.name, description: e.description,
    category: e.category, unit: e.unit, valueShape: e.valueShape,
  }));
}

export function getMetricDef(id) {
  return REGISTRY.find((e) => e.id === id) || null;
}

// Ids of every metric whose value should be snapshotted daily (trend:'snapshot') — the
// only way to get point-in-time-ratio history. Drives src/snapshotservice.js. Registry order.
export function snapshotMetricIds() {
  return REGISTRY.filter((e) => e.trend === 'snapshot').map((e) => e.id);
}

// Direction-aware Red/Amber/Green band. direction 'lower' = lower is better, 'higher' = higher
// is better. Returns null when not bandable (missing thresholds/direction or non-finite value).
export function band(value, thresholds, direction) {
  if (!thresholds || !direction || !Number.isFinite(value)) return null;
  const { good, amber } = thresholds;
  if (direction === 'lower') {
    if (value <= good) return 'good';
    if (value <= amber) return 'amber';
    return 'bad';
  }
  if (value >= good) return 'good';
  if (value >= amber) return 'amber';
  return 'bad';
}

// Validate one registry entry's shape. Returns an array of problem strings ([] = ok).
export function validateEntry(e) {
  if (!e || typeof e !== 'object') return ['entry is not an object'];
  const errs = [];
  const id = e.id || '(no id)';
  if (!e.id || typeof e.id !== 'string') errs.push('id must be a non-empty string');
  if (!e.name || typeof e.name !== 'string') errs.push(`${id}: name required`);
  if (!CATEGORIES.includes(e.category)) errs.push(`${id}: category must be one of ${CATEGORIES.join('/')}`);
  if (!UNITS.includes(e.unit)) errs.push(`${id}: unit must be one of ${UNITS.join('/')}`);
  if (!KINDS.includes(e.kind)) errs.push(`${id}: kind must be one of ${KINDS.join('/')}`);
  if (e.direction != null && e.direction !== 'lower' && e.direction !== 'higher') {
    errs.push(`${id}: direction must be lower/higher/null`);
  }
  if (e.kind === 'ratio') {
    if (typeof e.numeratorJql !== 'function') errs.push(`${id}: ratio needs numeratorJql(f,m)`);
    if (typeof e.denominatorJql !== 'function') errs.push(`${id}: ratio needs denominatorJql(f,m)`);
  } else if (typeof e.jql !== 'function') {
    errs.push(`${id}: needs jql(f,m)`);
  }
  if (e.kind === 'search') {
    if (typeof e.searchFields !== 'function') errs.push(`${id}: search needs searchFields(m)`);
    if (typeof e.compute !== 'function') errs.push(`${id}: search needs compute(issues,m,ctx)`);
  }
  if (e.drilldownJql != null && typeof e.drilldownJql !== 'function') {
    errs.push(`${id}: drilldownJql must be a function`);
  }
  return errs;
}
