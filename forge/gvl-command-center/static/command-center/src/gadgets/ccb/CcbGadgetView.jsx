import React from 'react';
import { ChartCard, KpiStat, GaugeTile, StatGrid } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useMetric } from '../shared/useMetric';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { bandIntent, successRatePct, successRateIntent, trdCoveragePct, trdGaugeIntent, countTiles } from './format';

// CCB/Release flagship: open-CCB KPI (ccb-open registry seam) + success/fail closed-outcome
// ratio + TRD-coverage gauge + the count breakdown (org-wide getCcbGadget composite).
export function CcbGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'CCB / Release';
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter);

  const { loading: mLoading, data: metric, error: mError } = useMetric('ccb-open', filters);
  const { loading: cLoading, data: composite, error: cError } = useResolver('getCcbGadget');

  if (mLoading || cLoading) return <GadgetFrame loading />;
  const error = mError || cError;
  if (error) return <GadgetFrame error={error} />;
  if (!composite || !metric) return <GadgetFrame loading />;

  const rate = successRatePct(composite);
  const trd = trdCoveragePct(composite);

  return (
    <ChartCard title={title} caption="Change-board throughput, success rate, and TRD coverage">
      <div style={{ display: 'grid', gap: 12 }}>
        <KpiStat value={String(metric.value ?? 0)} label="Open CCB changes" intent={bandIntent(metric.band)} />
        {/* Two band-coloured half-donut gauges in one idiom — success rate + TRD coverage.
            Null-honouring: a failed count read → GaugeTile "No data" centre, never a 0%. */}
        <div style={{ display: 'flex', gap: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
          <GaugeTile value={rate} min={0} max={100} target={90} label="Success rate"
            intent={successRateIntent(rate)} />
          <GaugeTile value={trd} max={100} target={100} label="TRD coverage"
            intent={trdGaugeIntent(trd)} />
        </div>
        <StatGrid items={countTiles(composite)} columns={2} />
      </div>
    </ChartCard>
  );
}
