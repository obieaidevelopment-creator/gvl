import React from 'react';
import { token } from '@atlaskit/tokens';
import { ComparisonStat, Lozenge } from '../../design-system';
import { useMetric } from '../../gadgets/shared/useMetric';
import { useResolver } from '../../gadgets/shared/useResolver';
import { useGlobalFilter } from '../../gadgets/shared/useGlobalFilter';
import { aggregateDeliveryHealth, classifyDeliveryBand, computePriorWindow, attentionNeeded, ringStops } from './devManagerHelpers';

const DASH = '—';
const MODULES = ['CVI', 'EIA', 'MVL', 'PTF', 'VFD'];

// Build the {module, dateRange} payload from the dashboard-wide global filter — additive,
// only-set keys forwarded, exactly as MetricsView's toFilters does.
function toFilters(filter) {
  if (!filter || (!filter.module && !filter.dateRange)) return undefined;
  const f = {};
  if (filter.module) f.module = filter.module;
  if (filter.dateRange) f.dateRange = filter.dateRange;
  return f;
}

// Delivery health and Attention needed are current-state snapshots (D-020): they read
// TODAY's status, so only the module dimension applies — a date window is never forwarded
// (on-time-pct's dateField would otherwise wrongly restrict the ring to items *resolved* in
// the window instead of showing today's per-module state).
function moduleOnlyFilters(filter) {
  return filter && filter.module ? { module: filter.module } : undefined;
}

// throughput-weekly's registry def has no moduleClause/`module` dimension (org-wide by design —
// see the KPI's own "org-wide (not module-scoped)" caption). Forwarding a `module` key it ignores
// would be dead-passing that misleads a reader of the call site into thinking it scopes; only the
// date window ever applies here.
function dateOnlyFilters(filter) {
  return filter && filter.dateRange ? { dateRange: filter.dateRange } : undefined;
}

function SectionLabel({ children }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: token('color.text.subtlest'), margin: '0 0 12px' }}>
      {children}
    </div>
  );
}

// Delivery health has no fitting single design-system primitive (a per-module RAG ring +
// legend, or a collapsed single-module PaceStatus) — this local wrapper mirrors KpiStat's
// own card chrome (§ DESIGN-SYSTEM-CONTRACT) so it sits flush in the same top-strip grid.
function KpiCard({ label, children, caption }) {
  return (
    <div
      style={{
        background: token('elevation.surface'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        padding: '14px 16px',
        boxShadow: token('elevation.shadow.raised'),
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: token('color.text.subtlest') }}>
        {label}
      </div>
      <div style={{ marginTop: 10 }}>{children}</div>
      {caption && (
        <div style={{ color: token('color.text.subtlest'), fontSize: 12, marginTop: 8 }}>{caption}</div>
      )}
    </div>
  );
}

function RagLegendRow({ color, count, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: token('color.text.subtle') }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
      <span>{`${count} ${label}`}</span>
    </div>
  );
}

// Delivery-health RAG severity -> Lozenge intent, for the single-module collapse. This is
// deliberately NOT the shared PaceStatus primitive: PaceStatus' own status->intent map is
// inverted for this axis ('behind' -> warning/orange, 'at-risk' -> danger/red), which made the
// single-module collapse disagree with the multi-module ring's own worst-band-is-red coloring
// (RagRing above paints On Track=success, At Risk=warning/orange, Behind=danger/red). PaceStatus
// itself is left untouched — other gadgets rely on its existing pace semantics.
const DELIVERY_INTENT = { 'on-track': 'success', 'at-risk': 'warning', 'behind': 'danger' };
const DELIVERY_TEXT = { 'on-track': 'On Track', 'at-risk': 'At Risk', 'behind': 'Behind' };

function DeliveryStatusLozenge({ status }) {
  const intent = DELIVERY_INTENT[status] || 'neutral';
  return <Lozenge intent={intent}>{DELIVERY_TEXT[status] || status}</Lozenge>;
}

// A 3-segment conic-gradient RAG ring (On Track / At Risk / Behind) — the mockup's own donut
// treatment. No existing design-system primitive renders a multi-band ring (RatioTile/
// ProgressRing are single-value), so this mirrors ProgressRing's own conic-gradient technique
// (same tokens) rather than introducing a new export for this one Slice-1 tile.
function RagRing({ deliveryHealth }) {
  const stops = ringStops(deliveryHealth);
  const success = token('color.chart.success.bold');
  const warning = token('color.chart.orange.bold');
  const danger = token('color.chart.danger.bold');
  const track = token('color.border');
  const background = stops
    ? `conic-gradient(${success} 0 ${stops.onTrackEndPct}%, ${warning} ${stops.onTrackEndPct}% ${stops.atRiskEndPct}%, ${danger} ${stops.atRiskEndPct}% 100%)`
    : track;
  return (
    <div
      role="img"
      aria-label={`Delivery health: ${deliveryHealth.total} of ${MODULES.length} modules banded`}
      style={{
        width: 88, height: 88, borderRadius: '50%', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', background,
      }}
    >
      <div style={{
        width: 64, height: 64, borderRadius: '50%', background: token('elevation.surface'),
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}
      >
        <div style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), fontVariantNumeric: 'tabular-nums' }}>
          {deliveryHealth.total || DASH}
        </div>
        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: token('color.text.subtlest') }}>
          modules
        </div>
      </div>
    </div>
  );
}

// DevManagerView — T-048 Slice 1: the top-strip of 4 at-a-glance KPIs for the Dev Manager
// persona dashboard. Composed entirely from EXISTING registry metrics/resolvers (zero new
// resolver): on-time-pct (x5, module-scoped), getAbandonedWork (same seam as Home's "Needs
// attention"), throughput-weekly, and lead-time-median. Missing/failed data renders "—" or a
// genuine 0 (never a fabricated number) per the T-027/029/030 honest-empty convention.
export function DevManagerView() {
  const { filter } = useGlobalFilter();
  const currentFilters = toFilters(filter);
  const snapshotFilters = moduleOnlyFilters(filter);
  const priorWindow = filter && filter.dateRange ? computePriorWindow(filter.dateRange) : null;
  const priorFilters = priorWindow ? { ...(currentFilters || {}), dateRange: priorWindow } : null;

  // ---- Delivery health: 5 module-scoped on-time-pct calls (existing registry metric) ----
  const onTimeCVI = useMetric('on-time-pct', { module: 'CVI' });
  const onTimeEIA = useMetric('on-time-pct', { module: 'EIA' });
  const onTimeMVL = useMetric('on-time-pct', { module: 'MVL' });
  const onTimePTF = useMetric('on-time-pct', { module: 'PTF' });
  const onTimeVFD = useMetric('on-time-pct', { module: 'VFD' });
  const perModule = { CVI: onTimeCVI, EIA: onTimeEIA, MVL: onTimeMVL, PTF: onTimePTF, VFD: onTimeVFD };
  const deliveryResults = MODULES.map((m) => ({ module: m, band: perModule[m].data ? perModule[m].data.band : null }));
  const deliveryHealth = aggregateDeliveryHealth(deliveryResults);
  const selectedModule = snapshotFilters ? snapshotFilters.module : null;

  // ---- Attention needed: existing getAbandonedWork resolver (already used by Home) ----
  const abandoned = useResolver('getAbandonedWork');
  const attn = attentionNeeded(abandoned.data, selectedModule);

  // ---- Throughput: existing throughput-weekly registry metric, + prior-window compare ----
  // Org-wide by the registry's own def (no moduleClause) — pass date-only filters, never module.
  const throughputFilters = dateOnlyFilters(filter);
  const throughputPriorFilters = priorWindow ? { dateRange: priorWindow } : null;
  const throughput = useMetric('throughput-weekly', throughputFilters);
  const throughputPrior = useMetric(priorWindow ? 'throughput-weekly' : null, throughputPriorFilters);

  // ---- Cycle time: existing lead-time-median registry metric, + prior-window compare ----
  const cycle = useMetric('lead-time-median', currentFilters);
  const cyclePrior = useMetric(priorWindow ? 'lead-time-median' : null, priorFilters);

  return (
    <section aria-label="Dev Manager">
      <div>
        <SectionLabel>Where are we right now</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          <KpiCard
            label="Delivery health"
            caption="On-time-delivery % per module (delivery slip vs baseline), banded On Track / At Risk / Behind against the same on-time-pct thresholds as the Metrics registry."
          >
            {selectedModule ? (
              (() => {
                const moduleResult = perModule[selectedModule];
                const status = classifyDeliveryBand(moduleResult && moduleResult.data ? moduleResult.data.band : null);
                return status ? <DeliveryStatusLozenge status={status} /> : <span style={{ color: token('color.text.subtlest') }}>{DASH}</span>;
              })()
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <RagRing deliveryHealth={deliveryHealth} />
                <div style={{ display: 'grid', gap: 6 }}>
                  <RagLegendRow color={token('color.chart.success.bold')} count={deliveryHealth.onTrack} label="On Track" />
                  <RagLegendRow color={token('color.chart.orange.bold')} count={deliveryHealth.atRisk} label="At Risk" />
                  <RagLegendRow color={token('color.chart.danger.bold')} count={deliveryHealth.behind} label="Behind" />
                </div>
              </div>
            )}
          </KpiCard>

          <KpiCard
            label="Attention needed"
            caption={
              attn.noData
                ? 'Abandoned-work signal read unavailable.'
                : attn.breakdown.length
                  ? `${attn.breakdown.map((b) => `${b.count} ${b.label.toLowerCase()}`).join(' · ')} — abandoned-work signals (S1/S2/S3/S4/S5/S6), same seam as Home's Needs attention.`
                  : "No abandoned-work signals — same seam as Home's Needs attention."
            }
          >
            <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.1, color: token('color.text'), fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}>
              {attn.noData ? DASH : attn.count}
            </div>
            {!attn.noData && attn.count > 0 && (
              <div style={{ marginTop: 8 }}>
                <Lozenge intent="danger">Needs you</Lozenge>
              </div>
            )}
          </KpiCard>

          <ComparisonStat
            label="Throughput"
            value={throughput.data && throughput.data.value != null ? throughput.data.value : null}
            unit=""
            sub="Median issues resolved per ISO week, org-wide (not module-scoped) — the date window still applies (throughput-weekly)."
            comparisons={
              throughputPrior.data && throughputPrior.data.value != null && throughput.data && throughput.data.value != null
                ? [{ kind: 'previous', value: throughputPrior.data.value, goodWhen: 'higher' }]
                : []
            }
          />

          <ComparisonStat
            label="Cycle time"
            value={cycle.data && cycle.data.value != null ? cycle.data.value : null}
            unit="d"
            sub="Median days created → resolved (lead-time proxy) — a full status-history cycle time would need a per-issue changelog fetch (Q-033b)."
            comparisons={
              cyclePrior.data && cyclePrior.data.value != null && cycle.data && cycle.data.value != null
                ? [{ kind: 'previous', value: cyclePrior.data.value, goodWhen: 'lower' }]
                : []
            }
          />
        </div>
      </div>
    </section>
  );
}
