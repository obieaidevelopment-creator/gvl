import React from 'react';
import { token } from '@atlaskit/tokens';
import { router } from '@forge/bridge';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { ChartCard, GaugeTile, StatGrid, DataList, chartPalette, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useMetric } from '../shared/useMetric';
import { useResolver } from '../shared/useResolver';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toFilters } from '../shared/toFilters';
import { bandIntent, defectBars, approvalTiles } from './format';

// Section subhead — matches the mockup `.subhead` (uppercase 12/700, subtlest, letter-spacing).
// text-transform is CSS-only, so the accessible name stays the written string.
const subhead = {
  fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase',
  color: token('color.text.subtlest'), margin: '2px 0 8px',
};
const axisTick = { fontSize: 11, fill: token('color.text.subtlest') };

// Quality & SOC2 flagship: SOC2 approval-coverage gauge (filter-aware soc2-coverage KPI) +
// defect-ratio-by-module + approval breakdown + the SOC2-gap offenders list.
// T-028: defect-ratio-by-module is filter-scoped (D-020) — the global module/date filter narrows
// which module rows are computed. Governance metrics (soc2-coverage KPI, approval counts, soc2
// gaps list) are intentionally org-wide (D-020 §b). An absent filter → org-wide (invariant d).
// Restyle: composes the (already token-restyled) design-system primitives; data wiring, the T-021
// read-bucket contract, the T-028 filter seam, and the null-honouring (T-027/029/030) are unchanged.
export function QualityGadgetView({ config }) {
  const cfg = config || {};
  const title = (cfg.title && cfg.title.trim()) || 'Quality & SOC2';
  // View-honoured display config (client-side only — no resolver/data-contract impact):
  const showGaps = cfg.showGaps !== false; // default: show the offenders list
  const gapRows = Number.isFinite(cfg.gapRows) && cfg.gapRows >= 0 ? Math.floor(cfg.gapRows) : 5;

  const { filter } = useGlobalFilter();
  const filters = toFilters(filter); // undefined when no filter active → resolver stays org-wide

  const { loading: mLoading, data: metric, error: mError } = useMetric('soc2-coverage', filters);
  // Filter forwarded so buildQueries scopes defectByModule; approval/gaps are org-wide (D-020).
  const { loading: cLoading, data: composite, error: cError } = useResolver('getQualityGadget', filters ? { filters } : undefined);

  if (mLoading || cLoading) return <GadgetFrame loading />;
  const error = mError || cError;
  if (error) return <GadgetFrame error={error} />;
  if (!composite || !metric) return <GadgetFrame loading />;

  const bars = defectBars(composite.defectByModule);
  const gaps = (composite.soc2Gaps || []).slice(0, gapRows).map((g) => ({
    key: g.key,
    primary: `${g.key}  ${g.summary}`,
    secondary: g.module || '—',
    onDrill: () => router.open(`/browse/${g.key}`),
  }));

  return (
    <ChartCard title={title} caption="SOC2 approval coverage, defect ratio, and open gaps">
      <div style={{ display: 'grid', gap: 16 }}>
        {/* SOC2 gate-coverage KPI gauge. null value → GaugeTile centre "—" (honest, T-030). */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <GaugeTile value={metric.value} max={100} target={metric.target ?? undefined}
            label="SOC2 coverage" intent={bandIntent(metric.band)} />
        </div>

        <StatGrid items={approvalTiles(composite.approval)} columns={3} />

        <div>
          <div style={subhead}>Defect ratio by module</div>
          {bars.length === 0 ? (
            <div style={{ color: surface.subtext, fontSize: 13, padding: '8px 0' }}>No issues by module.</div>
          ) : (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={bars}>
                <CartesianGrid stroke={surface.border} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="module" tick={axisTick} tickLine={false} axisLine={{ stroke: surface.border }} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} unit="%" width={34} />
                <Tooltip />
                <Bar dataKey="pct" name="Defect %" fill={chartPalette[0]} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {showGaps && (
          <div>
            <div style={subhead}>SOC2 gaps</div>
            <div style={{ fontSize: 11, color: token('color.text.subtlest'), margin: '-4px 0 8px' }}>
              Done, approval required, no Implemented By
            </div>
            <DataList items={gaps} emptyMessage="No SOC2 approval gaps — coverage is complete." />
          </div>
        )}
      </div>
    </ChartCard>
  );
}
