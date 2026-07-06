import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { ChartCard, DataList, chartPalette, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { yearBars, moduleItems } from './format';

// Throughput flagship: created-vs-resolved run chart per year + story-points-by-module breakdown.
// T-028: filter-scoped — the global module/date filter narrows the JQL in buildQueries so the
// chart and module breakdown reflect only the selected module/date window (D-020). An absent
// filter (undefined payload) produces the same org-wide result as before T-028 (invariant d).
export function ThroughputGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'Throughput';
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter); // undefined when no filter active → resolver stays org-wide
  const { loading, data, error } = useResolver('getThroughputGadget', filters ? { filters } : undefined);

  if (loading) return <GadgetFrame loading />;
  if (error) return <GadgetFrame error={error} />;
  if (!data) return <GadgetFrame loading />;

  const bars = yearBars(data.byYear);
  const items = moduleItems(data.spByModule);

  return (
    <ChartCard title={title} caption="Created vs resolved per year, and delivered story points by module">
      <div style={{ display: 'grid', gap: 12 }}>
        {bars.length === 0 ? (
          <div style={{ color: surface.subtext, fontSize: 13, padding: '8px 0' }}>No throughput data.</div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={bars}>
              <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="created" name="Created" fill={chartPalette[0]} />
              <Bar dataKey="resolved" name="Resolved" fill={chartPalette[1]} />
            </BarChart>
          </ResponsiveContainer>
        )}
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Story points by module</div>
          <DataList items={items} emptyMessage="No estimated work by module." />
        </div>
      </div>
    </ChartCard>
  );
}
