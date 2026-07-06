import React from 'react';
import { token } from '@atlaskit/tokens';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { KpiStat, ProgressRing, ChartCard, chartPalette, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { bandIntent } from '../metric-tile/format';
import { useReport } from './useReport';

// ReportView — the generic-report render layer (T-042 P1 Stage 2, §4.5). Consumes the runReport
// envelope via useReport and renders the two spine shapes:
//   scalar → a band-coloured KPI (KpiStat) or a ProgressRing (viz.options.display='ring').
//   series → a recharts bar / line / pie, constrained by the shape. viz.type is a RENDER toggle
//            (useReport does not re-query on a viz change).
// Null-honoring (T-027/029/030): a null scalar → "No data" (never a fabricated 0 / 0% ring); a
// null series point is KEPT as a gap for bar/line (connectNulls=false) and DROPPED for pie (a pie
// has no gap semantics); an empty series → "No data"; meta.truncated → a partial-results banner.
function isRunnable(config) {
  return !!(config && config.source && config.source.type && config.measure && config.measure.agg);
}

function formatReportValue(v) {
  if (v == null) return '—';
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
  if (Number.isInteger(v)) return v.toLocaleString();
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function TruncationBanner({ count }) {
  return (
    <div
      role="status"
      style={{
        fontSize: 12, color: token('color.text.warning'),
        background: token('color.background.warning'),
        border: `1px solid ${token('color.border.warning', '#F5CD47')}`,
        borderRadius: 4, padding: '6px 10px', marginBottom: 10,
      }}
    >
      Partial results — showing the first {count != null ? count.toLocaleString() : 'capped'} matches; refine the source to see all.
    </div>
  );
}

export function ReportView({ config }) {
  const { loading, data, error } = useReport(config);
  const viz = (config && config.viz) || {};
  const title = (config && config.name && config.name.trim()) || 'Report';

  if (!isRunnable(config)) {
    return <GadgetFrame empty emptyMessage="Configure this report in the gadget settings." />;
  }
  if (loading) return <GadgetFrame loading />;
  if (error) return <GadgetFrame error={error} />;
  if (!data) return <GadgetFrame loading />;

  const truncated = !!(data.meta && data.meta.truncated);
  const bannerCount = data.meta && data.meta.count;

  // ── scalar ──────────────────────────────────────────────────────────────────
  if (data.shape === 'scalar') {
    const d = data.data || {};
    const value = d.value;
    if (value == null) {
      // Honest no-data — never a fabricated 0 / 0% ring (the T-027/029/030 spine).
      return (
        <div>
          {truncated && <TruncationBanner count={bannerCount} />}
          <GadgetFrame empty emptyMessage="No data" />
        </div>
      );
    }
    const intent = bandIntent(d.band);
    // A ring is honest only as progress toward a target: pct = value/target (clamped). Without a
    // positive target a raw scalar has no percent meaning, so fall back to the stat rather than
    // clamp a real value to a misleading "100%". (Null already short-circuited to "No data" above.)
    const target = config && Number.isFinite(config.target) ? config.target : null;
    const isRing = viz.type === 'kpi' && viz.options && viz.options.display === 'ring' && target > 0;
    const ringPct = isRing ? Math.min(100, Math.max(0, (value / target) * 100)) : null;
    return (
      <div>
        {truncated && <TruncationBanner count={bannerCount} />}
        {isRing
          ? <ProgressRing pct={ringPct} label={title} intent={intent} />
          : <KpiStat value={formatReportValue(value)} label={title} intent={intent} />}
      </div>
    );
  }

  // ── matrix (field×field) ─────────────────────────────────────────────────────
  // A dense pivot grid rendered as a table (default) or a stacked bar (one series per column),
  // toggled by viz.type ('pivot' | 'stacked-bar') — a RENDER toggle, no re-query. A null cell is a
  // BLANK in the pivot (never a fabricated 0 / dash); the stacked bar passes null straight to
  // recharts (no bar segment) rather than coercing it to 0.
  if (data.shape === 'matrix') {
    const rowOrder = Array.isArray(data.rowOrder) ? data.rowOrder : [];
    const colOrder = Array.isArray(data.colOrder) ? data.colOrder : [];
    const cells = Array.isArray(data.data) ? data.data : [];
    if (rowOrder.length === 0 || colOrder.length === 0) {
      return <ChartCard title={title} isEmpty emptyMessage="No data" />;
    }
    const lookup = new Map(); // row → Map(col → value)
    for (const c of cells) {
      if (!lookup.has(c.row)) lookup.set(c.row, new Map());
      lookup.get(c.row).set(c.col, c.value);
    }
    const cellValue = (r, c) => {
      const rm = lookup.get(r);
      return rm && rm.has(c) ? rm.get(c) : null;
    };
    const matrixViz = viz.type === 'stacked-bar' ? 'stacked-bar' : 'pivot';

    if (matrixViz === 'stacked-bar') {
      const chartData = rowOrder.map((r) => {
        const row = { label: r };
        for (const c of colOrder) row[c] = cellValue(r, c); // null stays null (no fabricated 0)
        return row;
      });
      return (
        <ChartCard title={title}>
          {truncated && <TruncationBanner count={bannerCount} />}
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData}>
              <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              {colOrder.map((c, i) => (
                <Bar key={c} dataKey={c} stackId="matrix" fill={chartPalette[i % chartPalette.length]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      );
    }

    const th = { textAlign: 'right', padding: '6px 10px', fontSize: 12, color: token('color.text.subtle'), fontWeight: 600, borderBottom: `1px solid ${surface.border}` };
    const rh = { textAlign: 'left', padding: '6px 10px', fontSize: 12, color: token('color.text'), fontWeight: 600, whiteSpace: 'nowrap' };
    const td = { textAlign: 'right', padding: '6px 10px', fontSize: 13, color: token('color.text'), fontVariantNumeric: 'tabular-nums' };
    return (
      <ChartCard title={title}>
        {truncated && <TruncationBanner count={bannerCount} />}
        <div style={{ overflowX: 'auto' }}>
          <table data-testid="pivot-table" style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...rh, borderBottom: `1px solid ${surface.border}` }} />
                {colOrder.map((c) => <th key={c} scope="col" style={th}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rowOrder.map((r) => (
                <tr key={r}>
                  <th scope="row" style={rh}>{r}</th>
                  {colOrder.map((c) => {
                    const v = cellValue(r, c);
                    return <td key={c} style={td}>{v == null ? '' : formatReportValue(v)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    );
  }

  // ── series ──────────────────────────────────────────────────────────────────
  const points = Array.isArray(data.data) ? data.data : [];
  if (points.length === 0) {
    return <ChartCard title={title} isEmpty emptyMessage="No data" />;
  }
  const chartData = points.map((p) => ({ label: p.label, value: p.value }));
  const pieData = chartData.filter((d) => d.value != null); // pie has no gap semantics
  const vizType = viz.type || 'bar';

  let chart;
  if (vizType === 'pie') {
    chart = (
      <PieChart>
        <Pie data={pieData} dataKey="value" nameKey="label" outerRadius={80} label>
          {pieData.map((d, i) => <Cell key={d.label} fill={chartPalette[i % chartPalette.length]} />)}
        </Pie>
        <Tooltip />
        <Legend />
      </PieChart>
    );
  } else if (vizType === 'line') {
    chart = (
      <LineChart data={chartData}>
        <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip />
        {/* connectNulls=false → a null measure group renders as a gap, not a fabricated 0. */}
        <Line dataKey="value" stroke={chartPalette[0]} dot={false} strokeWidth={2} connectNulls={false} />
      </LineChart>
    );
  } else {
    chart = (
      <BarChart data={chartData}>
        <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip />
        <Bar dataKey="value" fill={chartPalette[0]} />
      </BarChart>
    );
  }

  return (
    <ChartCard title={title}>
      {truncated && <TruncationBanner count={bannerCount} />}
      <ResponsiveContainer width="100%" height={220}>
        {chart}
      </ResponsiveContainer>
    </ChartCard>
  );
}
