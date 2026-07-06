import React, { useEffect, useState } from 'react';
import { token } from '@atlaskit/tokens';
import { invoke, view } from '@forge/bridge';
import { ChartGadgetView } from './ChartGadgetView';

const MODULES = ['CVI', 'MVL', 'PTF', 'EIA', 'VFD'];

// ADS label-above form vocabulary (mockup Exhibit 3). Config, validation and submit are
// UNCHANGED; this is purely visual. The "Advanced options" disclosure is the subtle secondary.
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const previewLabel = { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: token('color.text.subtlest'), marginBottom: 8 };
const checkboxRow = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: token('color.text') };
const subtleBtn = { textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: token('color.text.subtle'), padding: 0 };
const saveBtn = (disabled) => ({
  fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  background: disabled ? token('color.background.disabled', '#091E4208') : token('color.background.brand.bold'),
  color: disabled ? token('color.text.disabled', '#A5ADBA') : token('color.text.inverse'),
});

export function ChartGadgetEdit({ config, onSubmit }) {
  const [metrics,       setMetrics]       = useState(null);
  const [metricId,      setMetricId]      = useState((config && config.metricId)    || '');
  const [title,         setTitle]         = useState((config && config.title)        || '');
  const [chartType,     setChartType]     = useState((config && config.chartType)    || 'auto');
  const [dateRange,     setDateRange]     = useState((config && config.dateRange)    || 30);
  const [moduleFilter,  setModuleFilter]  = useState((config && config.moduleFilter) || []);
  const [showTarget,    setShowTarget]    = useState(config ? config.showTarget !== false : true);
  const [showThresholds, setShowThresholds] = useState(!!(config && config.showThresholds));
  const [showAdvanced,  setShowAdvanced]  = useState(false);

  useEffect(() => {
    let live = true;
    invoke('listMetrics')
      .then((rows) => { if (live) setMetrics(rows || []); })
      .catch(()    => { if (live) setMetrics([]); });
    return () => { live = false; };
  }, []);

  const selectedMetric = metrics && metrics.find(m => m.id === metricId);
  const isScalar = !selectedMetric || selectedMetric.valueShape === 'scalar';

  const toggleModule = (mod) =>
    setModuleFilter(prev => prev.includes(mod) ? prev.filter(m => m !== mod) : [...prev, mod]);

  const save = () => {
    const cfg = {
      metricId, title, chartType, dateRange: Number(dateRange),
      moduleFilter, showTarget, showThresholds,
    };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  const previewConfig = { metricId, title, chartType, dateRange: Number(dateRange), showTarget, showThresholds };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div>
        <label style={fieldLabel} htmlFor="chart-metric">Metric</label>
        <select id="chart-metric" style={inputStyle} value={metricId} onChange={e => setMetricId(e.target.value)}>
          <option value="">— select —</option>
          {(metrics || []).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      <div>
        <label style={fieldLabel} htmlFor="chart-type">Chart type</label>
        <select id="chart-type" style={inputStyle} value={chartType} onChange={e => setChartType(e.target.value)}>
          <option value="auto">Auto</option>
          <option value="line">Line</option>
          <option value="area">Area</option>
          <option value="bar">Bar</option>
        </select>
      </div>

      <div>
        <label style={fieldLabel} htmlFor="chart-title">Title (optional)</label>
        <input id="chart-title" style={inputStyle} value={title}
          onChange={e => setTitle(e.target.value)} placeholder="defaults to the metric name" />
      </div>

      {isScalar && (
        <div>
          <label style={fieldLabel} htmlFor="chart-range">Date range</label>
          <select id="chart-range" style={inputStyle} value={dateRange} onChange={e => setDateRange(Number(e.target.value))}>
            <option value={30}>Last 30 days</option>
            <option value={60}>Last 60 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
      )}

      <button type="button" onClick={() => setShowAdvanced(a => !a)} style={subtleBtn}>
        Advanced options {showAdvanced ? '▾' : '▸'}
      </button>

      {showAdvanced && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <span style={fieldLabel}>Module filter (Phase 2 — stored, not yet applied to queries)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {MODULES.map(mod => (
                <label key={mod} style={checkboxRow}>
                  <input type="checkbox" checked={moduleFilter.includes(mod)} onChange={() => toggleModule(mod)} />
                  {mod}
                </label>
              ))}
            </div>
          </div>
          <label style={checkboxRow}>
            <input type="checkbox" checked={showTarget} onChange={e => setShowTarget(e.target.checked)} />
            Show target line
          </label>
          <label style={checkboxRow}>
            <input type="checkbox" checked={showThresholds} onChange={e => setShowThresholds(e.target.checked)} />
            Show threshold bands
          </label>
        </div>
      )}

      <div>
        <div style={previewLabel}>Preview</div>
        <ChartGadgetView config={previewConfig} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} disabled={!metricId} style={saveBtn(!metricId)}>{onSubmit ? 'Apply' : 'Save'}</button>
      </div>
    </div>
  );
}
