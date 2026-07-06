import React from 'react';
import { token } from '@atlaskit/tokens';
import { router } from '@forge/bridge';
import { KpiStat, DrilldownLink, TrendSparkline, ProgressRing } from '../../design-system';
import { useScopedMetric } from '../shared/useScopedMetric';
import { useSnapshots }    from '../shared/useSnapshots';
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { GadgetFrame }     from '../shared/GadgetFrame';
import { tileFormat, bandIntent } from './format';

// P2: dormant rollingWindow plumbing — convert a rolling-window config {days:N} to absolute
// {start,end} ISO dates (end=today, start=today−N days, YYYY-MM-DD strings). Activates in P2
// when date-dimensioned metrics (lead-time/on-time by resolutiondate) become scope-aware with
// an unambiguous window field; fix the UTC off-by-a-day edge then.
// Falls through for shapes that already carry {start,end} (no double-conversion).
function rollingWindow(days) {
  const fmt = (d) => d.toISOString().slice(0, 10);
  const end   = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  return { start: fmt(start), end: fmt(end) };
}

// Renders one scalar registry metric as a KpiStat (display.style='stat', default) or a
// band-coloured ProgressRing (display.style='ring', percent-unit metrics only).
//
// Config shape (T-041 P1):
//   { title?, metricId, scope?, dateWindow?, thresholds?, display?:{style?,sparkline?}, sparkline? }
//
// dateWindow shapes:
//   {days:N}        — rolling window; View converts to {start,end} ISO before forwarding to invoke.
//   {start,end,...} — already-resolved; forwarded as-is.
//
// Backward-compatible: absent scope/display/thresholds → byte-identical invoke + render to
// pre-T-041 behavior. The ring path is gated on unit==='percent' so count KPIs render as stat.
//
// Null-honoring (T-027): null value → "—"/no-data, never fabricated 0 or 0% ring.
export function MetricTileView({ config }) {
  const metricId    = config && config.metricId;
  // Sparkline: support both legacy top-level config.sparkline AND new config.display.sparkline.
  const showSparkline = !(config?.sparkline === false || config?.display?.sparkline === false);
  const displayStyle  = config?.display?.style || 'stat';

  const { filter } = useGlobalFilter();

  // An explicit non-default scope means the gadget has its own filter/jql scope configured.
  // 'default'/'global' → fall back to the global-filter path (byte-identical to pre-T-041).
  const hasExplicitScope = !!(
    config?.scope &&
    config.scope.type !== 'default' &&
    config.scope.type !== 'global'
  );

  // Build opts for useScopedMetric. Two mutually exclusive paths:
  //   Scoped path (filter/jql): forward scope + dateWindow — global filter ignored.
  //   Legacy path (no scope): forward global filter as `filters` — same invoke as pre-T-041.
  let opts;
  if (hasExplicitScope) {
    opts = { scope: config.scope };
    if (config.dateWindow) {
      // {days:N} → rolling window: convert to absolute ISO {start,end} so the backend
      // dateClause (which needs {start,end}) is live. Already-resolved shapes pass through.
      opts.dateWindow = config.dateWindow.days != null
        ? rollingWindow(config.dateWindow.days)
        : config.dateWindow;
    }
  } else if (filter && (filter.module || filter.dateRange)) {
    const filters = {};
    if (filter.module) filters.module = filter.module;
    if (filter.dateRange) filters.dateRange = filter.dateRange;
    opts = { filters };
  }
  // Forward thresholds in ALL scope modes — a Follow-global KPI's Target/Warn must not be
  // silently ignored. Only allocates opts when thresholds are set, preserving backward-compat:
  // {metricId}-only config with null filter → invoke({metricId}) byte-identical (no opts).
  if (config.thresholds) {
    opts = opts || {};
    opts.thresholds = config.thresholds;
  }
  // opts===undefined → invoke('getMetric', {metricId}) — byte-identical to no-filter legacy path.

  const { loading, data, error } = useScopedMetric(metricId, opts);
  const { points } = useSnapshots(metricId);

  if (!metricId) return <GadgetFrame empty emptyMessage="Pick a metric in the gadget settings." />;
  const seriesError = data && data.valueShape === 'series'
    ? 'This metric is not a single value — use a chart gadget.' : null;
  if (loading || error || seriesError) {
    return <GadgetFrame loading={loading} error={error || seriesError} />;
  }
  if (!data) return <GadgetFrame loading />;

  const title = (config.title && config.title.trim()) || data.name;
  const sub   = data.target != null ? `Target ${tileFormat(data.target, data.unit)}` : undefined;

  // Ring display: percent-unit metrics only (ProgressRing is percent-native; a count value of 4
  // would render as "4%", semantically wrong). Null value → "—" no-data guard (T-027 family).
  const showRing = displayStyle === 'ring' && data.unit === 'percent' && data.value != null;

  return (
    <div>
      {showRing ? (
        <ProgressRing pct={data.value} label={title} intent={bandIntent(data.band)} />
      ) : data.value == null && displayStyle === 'ring' ? (
        // Null ring path — explicit "—" no-data (T-027): never render a 0% ring for no-data.
        <div style={{ textAlign: 'center', fontSize: 28, fontWeight: 600, color: token('color.text.subtlest') }}>
          —
        </div>
      ) : (
        <KpiStat
          value={tileFormat(data.value, data.unit)}
          label={title}
          sub={sub}
          intent={bandIntent(data.band)}
        />
      )}
      {data.drilldownJql && (
        <div style={{ marginTop: 8, fontSize: 12 }}>
          <DrilldownLink onClick={() => router.open('/issues/?jql=' + encodeURIComponent(data.drilldownJql))}>
            View issues →
          </DrilldownLink>
        </div>
      )}
      {showSparkline && !hasExplicitScope && points.length >= 2 && (
        <div style={{ marginTop: 8 }}>
          <TrendSparkline
            data={points.map(p => p.value)}
            variant="area"
            intent={bandIntent(data.band)}
            width={160}
            height={28}
            label={title}
          />
        </div>
      )}
    </div>
  );
}
