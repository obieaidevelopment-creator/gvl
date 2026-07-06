// The 13 jira:dashboardGadget modules (manifest.yml → jira:dashboardGadget), each mapped to its
// REAL self-fetching GadgetView plus a representative config so a live preview renders populated.
// Titles match the manifest gadget titles — i.e. exactly what a user searches for in Jira's
// "Add gadget" dialog. Reused by DashboardsView's live gallery and (future) the SP-3 composer's
// gadget picker, so the descriptor stays UI-agnostic (no JSX here).
import { DeliveryGadgetView } from '../gadgets/delivery/DeliveryGadgetView';
import { ThroughputGadgetView } from '../gadgets/throughput/ThroughputGadgetView';
import { QualityGadgetView } from '../gadgets/quality/QualityGadgetView';
import { HoursGadgetView } from '../gadgets/hours/HoursGadgetView';
import { FlowGadgetView } from '../gadgets/flow/FlowGadgetView';
import { CcbGadgetView } from '../gadgets/ccb/CcbGadgetView';
import { SleGadgetView } from '../gadgets/sle/SleGadgetView';
import { AbandonedGadgetView } from '../gadgets/abandoned/AbandonedGadgetView';
import { MetricTileView } from '../gadgets/metric-tile/MetricTileView';
import { ChartGadgetView } from '../gadgets/chart/ChartGadgetView';
import { IssueListView } from '../gadgets/issue-list/IssueListView';
import { ControllerView } from '../gadgets/controller/ControllerView';
import { ReportView } from '../gadgets/report/ReportView';

// The 8 bespoke flagship gadgets are archive-tagged: labeled "[Archived] " + archived:true so
// catalog consumers (composer picker, dashboard gallery) can sort them last, WITHOUT removing
// them from the catalog, composer, or backend allow-list — they stay fully selectable/buildable.
// The configurable/engine gadgets below (gvl-metric-tile … gvl-report) are unlabeled and unaffected.
export const GADGET_CATALOG = [
  { key: 'gvl-delivery', title: '[Archived] GVL Delivery', View: DeliveryGadgetView, config: {}, archived: true },
  { key: 'gvl-throughput', title: '[Archived] GVL Throughput', View: ThroughputGadgetView, config: {}, archived: true },
  { key: 'gvl-quality', title: '[Archived] GVL Quality & SOC2', View: QualityGadgetView, config: {}, archived: true },
  { key: 'gvl-hours', title: '[Archived] GVL Hours', View: HoursGadgetView, config: {}, archived: true },
  { key: 'gvl-flow', title: '[Archived] GVL Flow', View: FlowGadgetView, config: {}, archived: true },
  { key: 'gvl-ccb', title: '[Archived] GVL CCB / Release', View: CcbGadgetView, config: {}, archived: true },
  { key: 'gvl-sle', title: '[Archived] GVL Service Level Expectation', View: SleGadgetView, config: { targetPct: 85, targetDays: 14 }, archived: true },
  { key: 'gvl-abandoned', title: '[Archived] GVL Abandoned Work', View: AbandonedGadgetView, config: {}, archived: true },
  { key: 'gvl-metric-tile', title: 'GVL Metric Tile', View: MetricTileView, config: { metricId: 'on-time-pct', title: 'On-time delivery', sparkline: true } },
  { key: 'gvl-chart', title: 'GVL Chart', View: ChartGadgetView, config: { metricId: 'lead-time-median', title: 'Lead time trend', chartType: 'line' } },
  { key: 'gvl-issue-list', title: 'GVL Issue List', View: IssueListView, config: { jql: 'project = UGVL AND statusCategory != Done', fields: ['status', 'assignee'], maxResults: 5, title: 'Open issues' } },
  { key: 'gvl-controller', title: 'GVL Dashboard Filter', View: ControllerView, config: {} },
  // Generic reporting gadget (T-042). A runnable grouped-series reportDef — count of open UGVL
  // issues by type — so the catalog/composer preview renders a populated bar chart (source.type +
  // measure.agg satisfy useReport.isRunnable; one dimension ⇒ the 'series' shape).
  { key: 'gvl-report', title: 'GVL Report', View: ReportView, config: {
    name: 'Open issues by type',
    source: { type: 'jql', jql: 'project = UGVL AND statusCategory != Done' },
    measure: { agg: 'count' },
    dimensions: [{ field: 'issuetype', kind: 'field' }],
    viz: { type: 'bar' },
  } },
];

// T-043 Slice 1 — Engine reportDef preset library.
// Presets are named, pre-filled gvl-report configs the composer offers as starting points.
// Each preset is SEPARATE from GADGET_CATALOG (not extra catalog rows) because:
//   (a) KNOWN_GADGET_KEYS is keyed by the gadget key string — duplicate 'gvl-report' rows
//       would be indistinguishable during validation.
//   (b) The composer picker would show 6 indistinguishable "GVL Report" rows.
// On add, a preset becomes { key: 'gvl-report', config: <reportDef> } — the reportDef IS
// the gvl-report config. Sources use literal JQL (Decision F-6 — not sandbox filter ids).
// All 6 use count + 1 field-dim only (buildable NOW; none need P1b engine extensions).
export const REPORT_PRESETS = [
  {
    key: 'preset-backlog-priority',
    title: 'Backlog by priority',
    reportDef: {
      name: 'Backlog by priority',
      source: { type: 'jql', jql: 'project=UGVL AND status in ("To Do","On Deck")' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'priority', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  {
    key: 'preset-resourcing-allocation',
    title: 'Resourcing strategy allocation',
    reportDef: {
      name: 'Resourcing strategy allocation',
      source: { type: 'jql', jql: 'project=UGVL AND cf[10661] is not EMPTY' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'customfield_10661', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  // T-045: CCB migrated into UGVL as a "Change Request" issue type, then archived —
  // project=CCB now returns ZERO issues (false-zero). Rewired to the migrated location,
  // scoped to Change Request (mirrors roledashboards.js's server-side CCB dashboard preset).
  {
    key: 'preset-ccb-outcomes',
    title: 'CCB outcomes by resolution',
    reportDef: {
      name: 'CCB outcomes by resolution',
      source: { type: 'jql', jql: 'project=UGVL AND issuetype="Change Request" AND status=Done' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'resolution', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  {
    key: 'preset-capex-opex',
    title: 'CAPEX/OPEX distribution',
    reportDef: {
      name: 'CAPEX/OPEX distribution',
      source: { type: 'jql', jql: 'project=UGVL AND cf[10663] is not EMPTY' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'customfield_10663', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  {
    key: 'preset-active-workload',
    title: 'Active workload by assignee',
    reportDef: {
      name: 'Active workload by assignee',
      source: { type: 'jql', jql: 'project=UGVL AND status in ("In Progress","In Test","Failed Testing")' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'assignee', kind: 'field' }],
      viz: { type: 'bar' },
    },
  },
  {
    key: 'preset-module-streams',
    title: 'Module streams by status',
    reportDef: {
      name: 'Module streams by status',
      source: { type: 'jql', jql: 'project=UGVL AND cf[10746] is not EMPTY' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'customfield_10746', kind: 'field' }],
      viz: { type: 'bar' },
    },
  },
];
