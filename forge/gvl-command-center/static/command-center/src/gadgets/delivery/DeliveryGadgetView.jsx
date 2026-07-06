import React from 'react';
import { token } from '@atlaskit/tokens';
import { router } from '@forge/bridge';
import { ChartCard, StatGrid, DataList, Lozenge, ProgressRing } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useMetric } from '../shared/useMetric';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { bandIntent, deliveryStats, deliveryTargetFlag } from './format';

// Delivery flagship: on-time-delivery % (filter-aware registry KPI) + slip summary + the
// At-Risk top-10 (org-wide composite from getDeliveryGadget). KPI scopes to the global
// module/date filter; the at-risk list is org-wide (see resolver note).
export function DeliveryGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'On-time delivery';
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter);

  const { loading: mLoading, data: metric, error: mError } = useMetric('on-time-pct', filters);
  const { loading: cLoading, data: composite, error: cError } = useResolver('getDeliveryGadget');

  if (mLoading || cLoading) return <GadgetFrame loading />;
  const error = mError || cError;
  if (error) return <GadgetFrame error={error} />;
  if (!composite) return <GadgetFrame loading />;

  // Ring/hero pct is a NUMBER (a non-finite pct silently renders 0%); the display string keeps
  // the "%" suffix. Prefer the filter-aware registry KPI, fall back to the composite headline.
  const onTimeValue = metric && metric.value != null ? metric.value : (composite.onTimePct ?? 0);
  const onTimePct = `${onTimeValue}%`;
  // Null-honouring (mirrors HomeView): the ring renders ONLY when the on-time value is real —
  // metric KPI or composite headline. Both absent → null → a neutral "—", never a 0% ring.
  const ringValue = metric && metric.value != null
    ? metric.value
    : (composite.onTimePct != null ? composite.onTimePct : null);
  const flag = deliveryTargetFlag(metric);
  const atRisk = composite.atRisk || [];
  const items = atRisk.map((r) => ({
    key: r.key,
    primary: `${r.key}  ${r.summary}`,
    secondary: r.module || '—',
    badge: <Lozenge intent="danger">+{r.slip}d</Lozenge>,
    onDrill: () => router.open(`/browse/${r.key}`),
  }));

  return (
    <ChartCard title={title} caption="Slip vs baseline on Projects & Epics">
      <div style={{ display: 'grid', gap: 12 }}>
        {/* Hero — band-coloured on-time ring beside the headline value + below-target flag
            (mirrors HomeView's delivery-health hero and the mock On-time gadget). */}
        <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
          {ringValue != null ? (
            <ProgressRing pct={ringValue} label="On time" intent={bandIntent(metric && metric.band)} />
          ) : (
            <div style={{ width: 112, textAlign: 'center', color: token('color.text.subtlest'), fontSize: 13 }}>—</div>
          )}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.1, color: token('color.text'),
              fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}>
              {onTimePct}
            </div>
            <div style={{ fontSize: 12, color: token('color.text.subtlest'), marginTop: 4 }}>
              On-time delivery{metric && metric.target != null ? ` · Target ${metric.target}%` : ''}
            </div>
            {flag && (
              <div style={{ marginTop: 8 }}>
                <Lozenge intent={flag.intent}>{flag.text}</Lozenge>
              </div>
            )}
          </div>
        </div>
        <StatGrid items={deliveryStats(composite)} columns={3} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>At risk (top {items.length})</div>
          <DataList items={items} emptyMessage="Nothing slipping — every delivered item is on time." />
        </div>
      </div>
    </ChartCard>
  );
}
