import React from 'react';
import {
  ResponsiveContainer, ComposedChart, BarChart,
  XAxis, YAxis, CartesianGrid, Tooltip, Line, Area, Bar, ReferenceLine,
} from 'recharts';
import {
  ChartCard, formatValue, chartPalette, intentColor, surface,
} from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useMetric }    from '../shared/useMetric';
import { useSnapshots } from '../shared/useSnapshots';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { toRechartsData, toBarData, UNIT_OPTS } from './format';

function fmtDate(iso) { return iso.slice(5).replace('-', ' '); }

function TrendTooltip({ active, payload, label, unit }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{ background: surface.card, border: `1px solid ${surface.border}`, borderRadius: 6, padding: '6px 10px', fontSize: 12, color: surface.text }}>
      <div style={{ color: surface.subtext, marginBottom: 2 }}>{label}</div>
      <div>{formatValue(payload[0].value, UNIT_OPTS[unit] || {})}</div>
    </div>
  );
}

function BarTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{ background: surface.card, border: `1px solid ${surface.border}`, borderRadius: 6, padding: '6px 10px', fontSize: 12, color: surface.text }}>
      <div style={{ color: surface.subtext, marginBottom: 2 }}>{label}</div>
      <div>{payload[0].value}</div>
    </div>
  );
}

export function ChartGadgetView({ config }) {
  const metricId     = config && config.metricId;
  const chartType    = (config && config.chartType) || 'auto';
  const dateRange    = (config && config.dateRange)  || 30;
  const showTarget   = !config || config.showTarget !== false;
  const showThresholds = !!(config && config.showThresholds);
  const { filter } = useGlobalFilter();
  // Forward the active global filter to the registry. Additive: a key is included only when set,
  // so module-only forwards exactly {module} (unchanged) and a date window adds {dateRange}. Only
  // the date-/module-aware metrics consume these; others ignore them at the registry sink.
  let filters;
  if (filter && (filter.module || filter.dateRange)) {
    filters = {};
    if (filter.module) filters.module = filter.module;
    if (filter.dateRange) filters.dateRange = filter.dateRange;
  }

  const { loading: mLoading, data: metric, error: mError } = useMetric(metricId, filters);
  const isSeriesMetric = !!(metric && metric.valueShape === 'series');

  // Call useSnapshots unconditionally (React hook rule). Pass null when series → no fetch.
  const { loading: sLoading, points: rawPoints, error: sError } = useSnapshots(
    metricId && !isSeriesMetric ? metricId : null
  );

  if (!metricId) return <GadgetFrame empty emptyMessage="Pick a metric in the gadget settings." />;
  if (mLoading)  return <GadgetFrame loading />;
  if (mError)    return <GadgetFrame error={mError} />;
  if (!metric)   return <GadgetFrame loading />;

  const title   = (config.title && config.title.trim()) || metric.name;
  const caption = metric.description;
  const unit    = metric.unit;

  if (isSeriesMetric) {
    const barData = toBarData(metric.value);
    return (
      <ChartCard title={title} caption={caption} isEmpty={barData.length === 0} emptyMessage="No data">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={barData}>
            <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
            <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip content={<BarTooltip />} />
            <Bar dataKey="count" fill={chartPalette[0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    );
  }

  // Trend mode — wait for snapshots
  if (sLoading) return <GadgetFrame loading />;
  if (sError)   return <GadgetFrame error={sError} />;

  const points       = toRechartsData(rawPoints, dateRange);
  const resolvedType = chartType === 'area' ? 'area' : 'line';

  if (points.length < 2) {
    return (
      <ChartCard title={title} caption={caption} isEmpty
        emptyMessage="No snapshot history yet — data accumulates daily." />
    );
  }

  return (
    <ChartCard title={title} caption={caption}>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={points}>
          <CartesianGrid stroke={surface.border} strokeDasharray="3 3" />
          <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={v => formatValue(v, UNIT_OPTS[unit] || {})} tick={{ fontSize: 11 }} />
          <Tooltip content={<TrendTooltip unit={unit} />} />
          {resolvedType === 'area'
            ? <Area dataKey="value" stroke={chartPalette[0]} fill={chartPalette[0]} fillOpacity={0.2} dot={false} strokeWidth={2} />
            : <Line  dataKey="value" stroke={chartPalette[0]} dot={false} strokeWidth={2} />
          }
          {showTarget && metric.target != null && (
            <ReferenceLine y={metric.target}
              stroke={intentColor('success')} strokeDasharray="4 2"
              label={{ value: 'Target', fill: surface.subtext, fontSize: 10 }} />
          )}
          {showThresholds && metric.thresholds && (
            <>
              <ReferenceLine y={metric.thresholds.good}
                stroke={intentColor('warning')} strokeDasharray="4 2"
                label={{ value: 'Good', fill: surface.subtext, fontSize: 10 }} />
              <ReferenceLine y={metric.thresholds.amber}
                stroke={intentColor('danger')} strokeDasharray="4 2"
                label={{ value: 'Amber', fill: surface.subtext, fontSize: 10 }} />
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
