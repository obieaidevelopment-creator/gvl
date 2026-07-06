import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { router } from '@forge/bridge';
import { Skeleton, EmptyState, ErrorState, Lozenge, DrilldownLink, TrendSparkline, ProgressRing } from '../../design-system';
import { useListMetrics } from '../useListMetrics';
import { useMetric } from '../../gadgets/shared/useMetric';
import { useSnapshots } from '../../gadgets/shared/useSnapshots';
import { useGlobalFilter } from '../../gadgets/shared/useGlobalFilter';
import { tileFormat, bandIntent } from '../../gadgets/metric-tile/format';

const DASH = '—';
// Backend band() emits good | amber | bad | null. State is carried by the band Lozenge (and, for
// %-metrics, the ProgressRing colour) — NOT the number, which stays neutral per the design system.
const BAND_LABEL = { good: 'On track', amber: 'Watch', bad: 'Off target' };
const RING_LABEL = 'Actual';
const CATEGORY_LABEL = { delivery: 'Delivery', flow: 'Flow', quality: 'Quality', compliance: 'Compliance', people: 'People' };
const CATEGORY_ORDER = ['delivery', 'flow', 'quality', 'compliance', 'people'];

// Build the {module,dateRange} filters payload from the dashboard-wide global filter — additive,
// exactly as MetricTileView does (only-set keys forwarded), so the board's tiles are filter-scoped.
function toFilters(filter) {
  if (!filter || (!filter.module && !filter.dateRange)) return undefined;
  const f = {};
  if (filter.module) f.module = filter.module;
  if (filter.dateRange) f.dateRange = filter.dateRange;
  return f;
}

function Heading() {
  return (
    <>
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 6px' }}>
        Metrics
      </h1>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), margin: '0 0 20px', lineHeight: 1.5 }}>
        Live registry metrics — band-scored against their targets and scoped by the top-bar filter,
        grouped by category. Each tile drills through to its issues.
      </p>
    </>
  );
}

function CategorySubhead({ children }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: token('color.text.subtlest'), margin: '0 0 12px' }}>
      {children}
    </div>
  );
}

// One live metric tile. Fans its own getMetric (scoped by the shared filter) + getSnapshots
// (scalar metrics only). HONESTY (T-027/029/030): a null/failed value renders "—" — never a
// fabricated 0 or a confident band. Percent metrics with a live value get a band-coloured ring;
// everything else gets a neutral value with a band Lozenge.
function MetricTile({ meta, filters }) {
  const { loading, data, error } = useMetric(meta.id, filters);
  const scalar = meta.valueShape !== 'series';
  const { points } = useSnapshots(scalar ? meta.id : null);

  const band = data ? data.band : null;
  const intent = bandIntent(band);
  const unit = data ? data.unit : meta.unit;
  const value = data ? data.value : null;
  const hasValue = scalar && Number.isFinite(value);
  const showRing = unit === 'percent' && hasValue;
  const target = data && data.target != null ? tileFormat(data.target, unit) : null;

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
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: token('color.text') }}>{meta.name}</span>
        {/* Self-honest: only band a tile that actually has a live value, even if a future metric
            ever wired `band` independently of the backend value/band() coupling. */}
        {hasValue && band && <Lozenge intent={intent}>{BAND_LABEL[band]}</Lozenge>}
      </div>

      {loading ? (
        <Skeleton height={40} />
      ) : showRing ? (
        <ProgressRing pct={value} label={RING_LABEL} intent={intent} />
      ) : (
        <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.1, color: token('color.text'), fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}>
          {error || !scalar ? DASH : tileFormat(value, unit)}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {target && <span style={{ fontSize: 12, color: token('color.text.subtlest') }}>Target {target}</span>}
        <Lozenge intent="neutral">{unit}</Lozenge>
      </div>

      {scalar && points.length >= 2 && (
        <TrendSparkline data={points.map((p) => p.value)} variant="area" intent={intent} width={160} height={28} label={meta.name} />
      )}

      {data && data.drilldownJql && (
        <div style={{ marginTop: 'auto', fontSize: 12 }}>
          <DrilldownLink onClick={() => router.open('/issues/?jql=' + encodeURIComponent(data.drilldownJql))}>
            View issues →
          </DrilldownLink>
        </div>
      )}
    </div>
  );
}

// Metrics — a live band-coloured metric board. Keeps the registry-list fetch (useListMetrics) and
// its loading/error/empty states, then fans a live getMetric over each id, grouped by category.
export function MetricsView() {
  const [refreshKey, setRefreshKey] = useState(0);
  const { loading, metrics, error } = useListMetrics(refreshKey);
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter);
  const retry = () => setRefreshKey((k) => k + 1);

  if (loading) {
    return (
      <section aria-label="Metrics">
        <Heading />
        <Skeleton height={48} />
      </section>
    );
  }

  if (error) {
    return (
      <section aria-label="Metrics">
        <Heading />
        <ErrorState message={error} onRetry={retry} />
      </section>
    );
  }

  if (!metrics || metrics.length === 0) {
    return (
      <section aria-label="Metrics">
        <Heading />
        <EmptyState message="No metrics defined in the registry." />
      </section>
    );
  }

  // Group by category in a fixed order, appending any unknown categories at the end.
  const cats = [
    ...CATEGORY_ORDER,
    ...[...new Set(metrics.map((m) => m.category))].filter((c) => !CATEGORY_ORDER.includes(c)),
  ];
  const groups = cats
    .map((cat) => ({ cat, items: metrics.filter((m) => m.category === cat) }))
    .filter((g) => g.items.length > 0);

  return (
    <section aria-label="Metrics">
      <Heading />
      <div style={{ display: 'grid', gap: 24 }}>
        {groups.map(({ cat, items }) => (
          <div key={cat}>
            <CategorySubhead>{CATEGORY_LABEL[cat] || cat}</CategorySubhead>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
              {items.map((m) => (
                <MetricTile key={m.id} meta={m} filters={filters} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
