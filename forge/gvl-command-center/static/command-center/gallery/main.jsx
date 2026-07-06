import React from 'react';
import { createRoot } from 'react-dom/client';
import { setGlobalTheme, token } from '@atlaskit/tokens';

// The REAL app shell + every gadget View/Edit. @forge/bridge is aliased to forge-bridge-mock.js
// (vite.gallery.config.js), so these render offline with gallery/fixtures.js data.
import App from '../src/App';

// T-036: the flagship "Dashboards" console view (horizontal sub-tabs → the 7 flagship gadgets),
// rendered directly so the visual gate can screenshot it against image #3.
import { FlagshipDashboardsView } from '../src/console/views/FlagshipDashboardsView';
// T-038 (SP-1): the enriched thin pages — the live Metrics board and the live Gadget Catalog —
// rendered directly so the visual gate screenshots them offline via the bridge mock + fixtures.
import { MetricsView } from '../src/console/views/MetricsView';
import { DashboardsView } from '../src/console/views/DashboardsView';
// SP-3 (T-040 stage ①): custom-dashboards read view (seeded fixture: 2 dashboards).
import { CustomDashboardsView } from '../src/console/views/CustomDashboardsView';
// SP-3 (T-040 stage ②): DashboardComposer — shown in standalone mode with a seeded dashboard list.
import { DashboardComposer } from '../src/console/views/DashboardComposer';
// T-048 Slice 1: bespoke Dev Manager persona dashboard — top-strip KPIs, rendered directly so
// the visual gate can screenshot it against the pinned 2026-07-05-dev-manager-dashboard mockup.
import { DevManagerView } from '../src/console/views/DevManagerView';

import { DeliveryGadgetView } from '../src/gadgets/delivery/DeliveryGadgetView';
import { DeliveryGadgetEdit } from '../src/gadgets/delivery/DeliveryGadgetEdit';
import { ThroughputGadgetView } from '../src/gadgets/throughput/ThroughputGadgetView';
import { ThroughputGadgetEdit } from '../src/gadgets/throughput/ThroughputGadgetEdit';
import { QualityGadgetView } from '../src/gadgets/quality/QualityGadgetView';
import { QualityGadgetEdit } from '../src/gadgets/quality/QualityGadgetEdit';
import { HoursGadgetView } from '../src/gadgets/hours/HoursGadgetView';
import { HoursGadgetEdit } from '../src/gadgets/hours/HoursGadgetEdit';
import { FlowGadgetView } from '../src/gadgets/flow/FlowGadgetView';
import { FlowGadgetEdit } from '../src/gadgets/flow/FlowGadgetEdit';
import { CcbGadgetView } from '../src/gadgets/ccb/CcbGadgetView';
import { CcbGadgetEdit } from '../src/gadgets/ccb/CcbGadgetEdit';
import { SleGadgetView } from '../src/gadgets/sle/SleGadgetView';
import { SleGadgetEdit } from '../src/gadgets/sle/SleGadgetEdit';
import { AbandonedGadgetView } from '../src/gadgets/abandoned/AbandonedGadgetView';
import { AbandonedGadgetEdit } from '../src/gadgets/abandoned/AbandonedGadgetEdit';
import { MetricTileView } from '../src/gadgets/metric-tile/MetricTileView';
import { MetricTileEdit } from '../src/gadgets/metric-tile/MetricTileEdit';
import { ChartGadgetView } from '../src/gadgets/chart/ChartGadgetView';
import { ChartGadgetEdit } from '../src/gadgets/chart/ChartGadgetEdit';
import { IssueListView } from '../src/gadgets/issue-list/IssueListView';
import { IssueListEdit } from '../src/gadgets/issue-list/IssueListEdit';
import { ControllerView } from '../src/gadgets/controller/ControllerView';
import { ControllerEdit } from '../src/gadgets/controller/ControllerEdit';
import { ReportView } from '../src/gadgets/report/ReportView';
import { ReportBuilder } from '../src/gadgets/report/ReportBuilder';

// The 12 dashboard gadgets, each with a representative config so its View/Edit render populated.
const GADGETS = [
  { key: 'delivery', label: 'Delivery', View: DeliveryGadgetView, Edit: DeliveryGadgetEdit, config: {} },
  { key: 'throughput', label: 'Throughput', View: ThroughputGadgetView, Edit: ThroughputGadgetEdit, config: {} },
  { key: 'quality', label: 'Quality & SOC2', View: QualityGadgetView, Edit: QualityGadgetEdit, config: {} },
  { key: 'hours', label: 'Hours', View: HoursGadgetView, Edit: HoursGadgetEdit, config: {} },
  { key: 'flow', label: 'Flow', View: FlowGadgetView, Edit: FlowGadgetEdit, config: {} },
  { key: 'ccb', label: 'CCB / Release', View: CcbGadgetView, Edit: CcbGadgetEdit, config: {} },
  { key: 'sle', label: 'SLE', View: SleGadgetView, Edit: SleGadgetEdit, config: { targetPct: 85, targetDays: 14 } },
  { key: 'abandoned', label: 'Abandoned Work', View: AbandonedGadgetView, Edit: AbandonedGadgetEdit, config: {} },
  // T-041 P1: scoped ring — on-time-pct with a saved-filter scope, ring display, amber band.
  // The gallery mock returns the fixture (87%) regardless of scope, so the ring renders populated.
  {
    key: 'metric-tile',
    label: 'KPI / Metric Tile',
    View: MetricTileView,
    Edit: MetricTileEdit,
    config: {
      metricId: 'on-time-pct',
      title: 'On-time delivery',
      scope: { type: 'filter', filterId: '1001' },
      thresholds: { good: 90, amber: 70 },
      display: { style: 'ring', sparkline: false },
    },
  },
  { key: 'chart', label: 'Chart', View: ChartGadgetView, Edit: ChartGadgetEdit, config: { metricId: 'lead-time-median', title: 'Lead time trend', chartType: 'line' } },
  { key: 'issue-list', label: 'Issue List', View: IssueListView, Edit: IssueListEdit, config: { jql: 'project = UGVL AND statusCategory != Done', fields: ['status', 'assignee'], maxResults: 5, title: 'Open issues' } },
  { key: 'controller', label: 'Dashboard Filter (Controller)', View: ControllerView, Edit: ControllerEdit, config: {} },
  // T-042 P1: generic Report gadget — shown as both spine shapes so the visual gate covers the
  // KPI (scalar) and the chart (series) render paths. The Edit (ReportBuilder) is shared.
  {
    key: 'report-scalar',
    label: 'Report — KPI (scalar)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Open CVIs',
      source: { type: 'jql', jql: 'project = CVI AND statusCategory != Done' },
      measure: { agg: 'count' },
      dimensions: [],
      viz: { type: 'kpi', options: { display: 'stat' } },
    },
  },
  {
    key: 'report-series',
    label: 'Report — Chart (series)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Issues by type',
      source: { type: 'jql', jql: 'project = CVI' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'issuetype', kind: 'field' }],
      viz: { type: 'bar' },
    },
  },
  // T-042 P1 Fix 1 — colour thresholds drive a live band. The band colours the ProgressRing via
  // the REAL registry band() (gallery runReport). value 128, target 200 (→ 64% for Fix 2) with
  // three threshold sets → GREEN / AMBER / RED, proving the colour tracks the thresholds (the
  // shipped colour-thresholds control is no longer dead). NOTE: ReportView's plain STAT number is
  // intentionally neutral (KpiStat: "state carried by the ring/lozenge, not the number colour") —
  // the band colour surfaces on the ring, which is the mockup's KPI archetype.
  {
    key: 'report-ring', // GREEN — 128 >= good(120) → 'good'
    label: 'Report — Ring · green (128 ≥ target-band)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Delivered vs target',
      source: { type: 'jql', jql: 'project = CVI AND statusCategory = Done' },
      measure: { agg: 'count' },
      dimensions: [],
      viz: { type: 'kpi', options: { display: 'ring' } },
      thresholds: { good: 120, amber: 80, direction: 'higher' },
      target: 200,
    },
  },
  {
    key: 'report-kpi-coloured', // AMBER — 100 <= 128 < 150 → 'amber'
    label: 'Report — Ring · amber (below target)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Delivered vs target',
      source: { type: 'jql', jql: 'project = CVI AND statusCategory = Done' },
      measure: { agg: 'count' },
      dimensions: [],
      viz: { type: 'kpi', options: { display: 'ring' } },
      thresholds: { good: 150, amber: 100, direction: 'higher' },
      target: 200,
    },
  },
  {
    key: 'report-kpi-red', // RED — 128 < amber(150) → 'bad'
    label: 'Report — Ring · red (below warn)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Delivered vs target',
      source: { type: 'jql', jql: 'project = CVI AND statusCategory = Done' },
      measure: { agg: 'count' },
      dimensions: [],
      viz: { type: 'kpi', options: { display: 'ring' } },
      thresholds: { good: 200, amber: 150, direction: 'higher' },
      target: 200,
    },
  },
  // T-042 P1 — series pie variant (viz toggle over the same series shape).
  {
    key: 'report-series-pie',
    label: 'Report — Chart (pie)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Issues by type',
      source: { type: 'jql', jql: 'project = CVI' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'issuetype', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  // T-042 P1c — 2-dim field×field MATRIX shape, both viz paths (pivot table + stacked bar) so the
  // visual gate covers the new render surface over the same {row,col,value} shape production emits.
  {
    key: 'report-matrix-pivot',
    label: 'Report — Matrix (pivot table)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Assignee × Status',
      source: { type: 'jql', jql: 'project = CVI' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'assignee', kind: 'field' }, { field: 'status', kind: 'field' }],
      viz: { type: 'pivot' },
    },
  },
  {
    key: 'report-matrix-stacked',
    label: 'Report — Matrix (stacked bar)',
    View: ReportView,
    Edit: ReportBuilder,
    config: {
      name: 'Assignee × Status',
      source: { type: 'jql', jql: 'project = CVI' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'assignee', kind: 'field' }, { field: 'status', kind: 'field' }],
      viz: { type: 'stacked-bar' },
    },
  },
];

// ---- gallery chrome (token-based so the harness itself reads light/native) ----

function Eyebrow({ children }) {
  return (
    <div style={{
      fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
      color: token('color.text'), background: token('color.background.neutral'),
      borderRadius: 4, padding: '3px 8px', display: 'inline-block',
    }}>{children}</div>
  );
}

function SectionHeader({ eyebrow, desc }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '0 0 14px' }}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <span style={{ color: token('color.text.subtle'), fontSize: 13 }}>{desc}</span>
    </div>
  );
}

// Mock "gadget tile" chrome — mirrors the mockup's .gadget (grip · title · refresh/config controls).
function GadgetTile({ title, tileId, children }) {
  const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' };
  return (
    <div data-tile={tileId} style={{
      background: token('elevation.surface'),
      border: `1px solid ${token('color.border')}`,
      borderRadius: 8,
      boxShadow: token('elevation.shadow.raised'),
      overflow: 'hidden',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '10px 8px 10px 14px',
        borderBottom: `1px solid ${token('color.border')}`,
      }}>
        <span style={{ color: token('color.text.subtlest'), display: 'flex' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="9" cy="6" r="1.4" /><circle cx="15" cy="6" r="1.4" />
            <circle cx="9" cy="12" r="1.4" /><circle cx="15" cy="12" r="1.4" />
            <circle cx="9" cy="18" r="1.4" /><circle cx="15" cy="18" r="1.4" />
          </svg>
        </span>
        <span style={{ fontSize: 14, fontWeight: 600, color: token('color.text') }}>{title}</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 2, color: token('color.text.subtlest') }}>
          <span style={{ display: 'flex', padding: 4 }}>
            <svg {...icon}><path d="M20 11a8 8 0 1 0-.9 4.5" /><path d="M20 5v6h-6" /></svg>
          </span>
          <span style={{ display: 'flex', padding: 4 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
            </svg>
          </span>
        </span>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </div>
  );
}

// Mock config-panel chrome — mirrors the mockup's Edit modal header ("Configure gadget" + title).
function EditCard({ title, editId, children }) {
  return (
    <div data-edit={editId} style={{
      background: token('elevation.surface'),
      border: `1px solid ${token('color.border')}`,
      borderRadius: 8,
      boxShadow: token('elevation.shadow.raised'),
      overflow: 'hidden',
    }}>
      <div style={{ padding: '14px 16px 10px', borderBottom: `1px solid ${token('color.border')}` }}>
        <div style={{
          fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
          color: token('color.text.subtlest'),
        }}>Configure gadget</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: token('color.text'), marginTop: 3 }}>{title}</div>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </div>
  );
}

const gridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, 460px)',
  gap: 16,
  alignItems: 'start',
  justifyContent: 'start',
};

function Gallery() {
  return (
    <div style={{ maxWidth: 1500, margin: '0 auto', padding: '32px 24px 80px' }}>
      <header style={{ marginBottom: 36 }}>
        <div style={{
          fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase',
          color: token('color.link'),
        }}>GVL Command Center · Visual gate</div>
        <h1 style={{ fontSize: 28, fontWeight: 600, color: token('color.text'), margin: '8px 0 6px', letterSpacing: '-0.01em' }}>
          Conformance gallery — real components, light theme
        </h1>
        <p style={{ margin: 0, color: token('color.text.subtle'), fontSize: 15, maxWidth: '70ch', lineHeight: 1.5 }}>
          Every surface below is a REAL component rendered with static fixtures (no @forge/bridge).
          Screenshot and diff against <code>design-mockups/command-center-v1.html</code>. Numbers are
          representative sample data, not live.
        </p>
      </header>

      {/* ---- Console (globalPage) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader eyebrow="Console" desc="The Command Center globalPage — left-nav shell, default Home view." />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <App />
        </div>
      </section>

      {/* ---- Console → Dashboards (T-036 flagship sub-tabs) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader eyebrow="Console · Dashboards" desc="The flagship 'Dashboards' console view — horizontal sub-tab bar over the 7 flagship gadgets (default: Delivery). Image #3 parity." />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <FlagshipDashboardsView />
        </div>
      </section>

      {/* ---- Console → Dev Manager (T-048 Slice 1 — top-strip KPIs) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader
          eyebrow="Console · Dev Manager (new, Slice 1)"
          desc="Top-strip KPIs: Delivery health (5x module-scoped on-time-pct -> RAG ring/legend), Attention needed (getAbandonedWork), Throughput + Cycle time (throughput-weekly / lead-time-median). Zero new resolver."
        />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <DevManagerView />
        </div>
      </section>

      {/* ---- Console → Metrics (T-038 SP-1 live metric board) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader eyebrow="Console · Metrics" desc="The enriched Metrics page — a live band-coloured metric board, grouped by category, with drill-through. Filter-scoped via the shared global filter." />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <MetricsView />
        </div>
      </section>

      {/* ---- Console → Gadget Catalog (T-038 SP-1 live gadget gallery) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader eyebrow="Console · Gadget Catalog" desc="The enriched Gadget Catalog — a live preview card per dashboard gadget (lazy-mounted) with an add-to-dashboard note." />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <DashboardsView />
        </div>
      </section>

      {/* ---- Console → Custom Dashboards (SP-3 / T-040 stage ①) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader
          eyebrow="Console · Custom Dashboards"
          desc="SP-3 (T-040 stage ①): org-shared custom dashboards — sub-tab view listing saved dashboards and rendering each gadget via its real *GadgetView. Seeded with 2 fixture dashboards."
        />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          <CustomDashboardsView />
        </div>
      </section>

      {/* ---- Dashboard Composer — new (SP-3 / T-040 stage ②) ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader
          eyebrow="Console · Dashboard Composer (new)"
          desc="SP-3 (T-040 stage ②): admin write UI — create/edit a custom dashboard. Gadget picker + per-gadget *GadgetEdit panels (via onSubmit prop). Save calls saveCustomDashboards (adminOnly, server-validated)."
        />
        <div style={{
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          padding: 24,
          background: token('elevation.surface'),
          boxShadow: token('elevation.shadow.raised'),
        }}>
          {/* Standalone new-dashboard composer. onClose is a no-op in the gallery (would navigate away). */}
          <DashboardComposer
            dashboards={[
              { id: 'gallery-sample-1', name: 'Sprint Overview', gadgets: [{ key: 'gvl-delivery', config: {} }] },
            ]}
            editTarget={null}
            onClose={() => {}}
          />
        </div>
      </section>

      {/* ---- Gadget Views ---- */}
      <section style={{ marginBottom: 44 }}>
        <SectionHeader eyebrow="Gadget views" desc="All 13 dashboard gadgets, each inside a mock gadget tile (Report shown as both scalar KPI and series chart)." />
        <div style={gridStyle}>
          {GADGETS.map(({ key, label, View, config }) => (
            <GadgetTile key={key} tileId={key} title={label}>
              <View config={config} />
            </GadgetTile>
          ))}
        </div>
      </section>

      {/* ---- Gadget Edits ---- */}
      <section>
        <SectionHeader eyebrow="Gadget configuration" desc="Each gadget's Edit panel — the depth behind the dashboard." />
        <div style={gridStyle}>
          {GADGETS.map(({ key, label, Edit, config }) => (
            <EditCard key={key} editId={key} title={label}>
              <Edit config={config} />
            </EditCard>
          ))}
        </div>
      </section>
    </div>
  );
}

// Force LIGHT before first render (spec §0.2 / §1). theme.js is owned by a parallel agent and may
// still be 'auto'; the gallery is a conformance harness, so it fixes light itself to guarantee the
// screenshot is the approved light theme regardless of theme.js state.
async function start() {
  try {
    await setGlobalTheme({ colorMode: 'light' });
  } finally {
    document.body.style.margin = '0';
    document.body.style.background = token('elevation.surface.sunken');
    document.body.style.color = token('color.text');
    document.body.style.fontFamily =
      '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
    createRoot(document.getElementById('root')).render(<Gallery />);
  }
}
start();
