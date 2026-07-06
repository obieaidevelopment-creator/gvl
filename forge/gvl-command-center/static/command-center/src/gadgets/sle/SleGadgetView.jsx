import React from 'react';
import { ChartCard, KpiStat, GaugeTile, StatGrid, Lozenge, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useResolver } from '../shared/useResolver';
import { targetFromConfig, sleIntent, percentileTiles, commitmentLabel } from './format';

// SLE (Service Level Expectation) flagship: cycle-time percentiles + "X% of items complete
// within N days" against a configurable target. Org-wide composite (getSleGadget) — no registry
// KPI / global filter. The target (confidence % + day budget) comes from the Edit config and is
// forwarded to the resolver, which computes attainment server-side (one source of math truth).
export function SleGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'Service Level Expectation';
  const target = targetFromConfig(config);
  const { loading, data, error } = useResolver('getSleGadget', target);

  if (loading) return <GadgetFrame loading />;
  if (error) return <GadgetFrame error={error} />;
  if (!data) return <GadgetFrame loading />;

  const caption = `Target: ${target.targetPct}% of items within ${target.targetDays} days`;

  // Empty-population guard (T-027): no completed items → no cycle-time data. Render "no data",
  // NEVER a confident 0% attainment / 0-day band.
  if (!data.n) {
    return (
      <ChartCard title={title} caption={caption} isEmpty
        emptyMessage="No completed items yet — no cycle-time data to measure against the SLE." />
    );
  }

  const met = data.met === true;
  const intent = sleIntent(data.met);

  return (
    <ChartCard title={title} caption={`Cycle time (resolved − created) over ${data.n} completed items`}>
      <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 12, color: surface.subtext }}>{caption}</div>
          <Lozenge intent={intent}>{met ? 'SLE met' : 'Below target'}</Lozenge>
        </div>
        <KpiStat
          value={`${data.attainmentPct}%`}
          label={`Completed within ${target.targetDays} days`}
          intent={intent}
          sub={`SLE target ${target.targetPct}%`}
        />
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <GaugeTile value={data.attainmentPct} min={0} max={100} target={target.targetPct}
            label={`vs ${target.targetPct}% target`} intent={intent} />
        </div>
        <StatGrid items={percentileTiles(data)} columns={3} />
        <div style={{ fontSize: 12, color: surface.subtext }}>{commitmentLabel(data)}</div>
      </div>
    </ChartCard>
  );
}
