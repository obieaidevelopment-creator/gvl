import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { ChartCard, StatGrid, Lozenge, chartPalette, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useMetric } from '../shared/useMetric';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { statusTiles, agingBars, stalledCount } from './format';

// Flow flagship: status distribution (To Do / In Progress / Done, filter-scoped composite) +
// aging-WIP buckets (aging-wip registry series).
// T-028: filter-scoped — the global module filter narrows the status-dist counts to the selected
// module (D-020). Date filtering is not applied to the current-state snapshot queries. An absent
// filter (undefined payload) produces the same org-wide result as before T-028 (invariant d).
export function FlowGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'Flow';
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter); // undefined when no filter active → resolver stays org-wide

  const { loading: mLoading, data: aging, error: mError } = useMetric('aging-wip', filters);
  const { loading: cLoading, data: composite, error: cError } = useResolver('getFlowGadget', filters ? { filters } : undefined);

  if (mLoading || cLoading) return <GadgetFrame loading />;
  const error = mError || cError;
  if (error) return <GadgetFrame error={error} />;
  if (!composite || !aging) return <GadgetFrame loading />;

  const bars = agingBars(aging.value);
  const stalled = stalledCount(aging.value);

  return (
    <ChartCard title={title} caption="Where work sits, and what is aging">
      <div style={{ display: 'grid', gap: 12 }}>
        <StatGrid items={statusTiles(composite.statusDist)} columns={3} />
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>Aging WIP</div>
            {stalled > 0 && <Lozenge intent="danger">{stalled} stalled (30d+)</Lozenge>}
          </div>
          {bars.length === 0 ? (
            <div style={{ color: surface.subtext, fontSize: 13, padding: '8px 0' }}>No in-progress work.</div>
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={bars}>
                <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill={chartPalette[0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </ChartCard>
  );
}
