import React from 'react';
import { token } from '@atlaskit/tokens';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { ChartCard, StatGrid, formatValue, chartPalette, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { teamTiles, personBars, totalHours } from './format';

// Hours flagship: Dev/QA team totals + per-person top-12 dev/qa split (D-006), from native
// worklog hours (D-004). Chart/stat archetype — a total-hours KPI hero over the Dev/QA stat
// split and the top-contributor bar chart (T-035 restyle; primitives from the design system).
// T-028: filter-scoped — the global module filter narrows hours to the selected module (D-020).
// Date filtering is not applied at the JQL layer (timespent is cumulative, not date-windowed).
// An absent filter (undefined payload) produces the same org-wide result as before T-028 (d).
export function HoursGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'Hours logged';
  const { filter } = useGlobalFilter();
  const filters = toFilters(filter); // undefined when no filter active → resolver stays org-wide
  const { loading, data, error } = useResolver('getHoursGadget', filters ? { filters } : undefined);

  if (loading) return <GadgetFrame loading />;
  if (error) return <GadgetFrame error={error} />;
  if (!data) return <GadgetFrame loading />;

  const bars = personBars(data.byPerson);

  return (
    <ChartCard title={title} caption="Native worklog hours — team totals and per-person split">
      <div style={{ display: 'grid', gap: 16 }}>
        {/* KPI hero — total logged hours. formatValue honours null → "—" (never a fabricated 0). */}
        <div>
          <div
            style={{
              fontSize: 34,
              fontWeight: 600,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              color: surface.text,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatValue(totalHours(data), { unit: 'h' })}
          </div>
          <div style={{ fontSize: 12, color: token('color.text.subtlest'), marginTop: 6 }}>
            Total logged hours · Dev + QA
          </div>
        </div>

        <StatGrid items={teamTiles(data)} columns={2} />

        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: token('color.text.subtlest'),
              marginBottom: 8,
            }}
          >
            Top contributors
          </div>
          {bars.length === 0 ? (
            <div style={{ color: surface.subtext, fontSize: 13, padding: '8px 0' }}>No logged hours yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={bars}>
                <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: token('color.text.subtlest') }}
                  interval={0}
                  angle={-30}
                  textAnchor="end"
                  height={60}
                />
                <YAxis tick={{ fontSize: 11, fill: token('color.text.subtlest') }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="dev" name="Dev" fill={chartPalette[0]} />
                <Bar dataKey="qa" name="QA" fill={chartPalette[1]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </ChartCard>
  );
}
