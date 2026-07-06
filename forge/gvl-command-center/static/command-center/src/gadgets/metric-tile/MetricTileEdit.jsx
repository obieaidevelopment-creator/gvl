import React, { useEffect, useState } from 'react';
import { token } from '@atlaskit/tokens';
import { invoke, view } from '@forge/bridge';
import { MetricTileView } from './MetricTileView';
import { ScopeControl } from '../shared/ScopeControl';

// Scope modes for the KPI/Metric tile — Follow-global / Saved-filter / JQL (T-041). Shared
// ScopeControl renders these; the Report builder reuses ScopeControl with its own modes.
const SCOPE_MODES = [
  { value: 'default', label: 'Follow global' },
  { value: 'filter', label: 'Saved filter' },
  { value: 'jql', label: 'JQL' },
];

// ── ADS label-above form vocabulary (mockup Exhibit 3) ────────────────────────
const fieldLabel = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: token('color.text.subtle'), marginBottom: 4,
};
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const smallInput = { ...inputStyle, width: '100%' };
const previewLabel = {
  fontSize: 11, fontWeight: 700, letterSpacing: '.08em',
  textTransform: 'uppercase', color: token('color.text.subtlest'), marginBottom: 8,
};
const checkboxRow = {
  display: 'flex', alignItems: 'center', gap: 8,
  fontSize: 14, color: token('color.text'),
};
const radioRow = { ...checkboxRow };
const saveBtn = (disabled) => ({
  fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  background: disabled ? token('color.background.disabled', '#091E4208') : token('color.background.brand.bold'),
  color: disabled ? token('color.text.disabled', '#A5ADBA') : token('color.text.inverse'),
});
const sectionLabel = {
  fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase',
  color: token('color.text.subtlest'), marginBottom: 6,
};
const inlineGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };

// Parse a scope config into scopeMode/filterId/jql for controlled state.
function parseScope(scope) {
  if (!scope || scope.type === 'default' || scope.type === 'global') return { mode: 'default', filterId: '', jql: '' };
  if (scope.type === 'filter') return { mode: 'filter', filterId: scope.filterId || '', jql: '' };
  if (scope.type === 'jql')    return { mode: 'jql',    filterId: '', jql: scope.jql || '' };
  return { mode: 'default', filterId: '', jql: '' };
}

// KPI/Metric gadget Edit panel — Exhibit-3 depth (T-041 P1).
// Emits full config: { metricId, title, scope, thresholds, display:{style,sparkline} }.
// Backward-compat: onSubmit absent → view.submit(cfg) (byte-identical T-040 mechanism).
export function MetricTileEdit({ config, onSubmit }) {
  const initialScope = parseScope(config && config.scope);

  const [metrics,       setMetrics]       = useState(null);
  const [jiraFilters,   setJiraFilters]   = useState([]);
  const [metricId,      setMetricId]      = useState((config && config.metricId) || '');
  const [title,         setTitle]         = useState((config && config.title)    || '');

  // Scope
  const [scopeMode,     setScopeMode]     = useState(initialScope.mode);
  const [filterId,      setFilterId]      = useState(initialScope.filterId);
  const [jql,           setJql]           = useState(initialScope.jql);

  // Thresholds — stored as strings; coerced to numbers on save.
  // Backend band() uses { good, amber } keys — "Target" = good, "Warn" = amber.
  const [threshGood,    setThreshGood]    = useState(
    config && config.thresholds && config.thresholds.good != null
      ? String(config.thresholds.good) : ''
  );
  const [threshAmber,   setThreshAmber]   = useState(
    config && config.thresholds && config.thresholds.amber != null
      ? String(config.thresholds.amber) : ''
  );

  // Display
  const [displayStyle,  setDisplayStyle]  = useState(
    (config && config.display && config.display.style) || 'stat'
  );
  const [sparkline,     setSparkline]     = useState(
    config ? (
      config.display != null
        ? config.display.sparkline !== false
        : config.sparkline !== false
    ) : true
  );

  // Load metric catalog (scalar only) + saved Jira filters.
  useEffect(() => {
    let live = true;
    invoke('listMetrics')
      .then((rows) => {
        if (live) setMetrics((rows || []).filter((m) => m.valueShape === 'scalar'));
      })
      .catch(() => { if (live) setMetrics([]); });
    invoke('listJiraFilters')
      .then((r) => {
        if (!live) return;
        // Accept both {ok:true, filters:[...]} and bare [] (smoke-test mock returns []).
        const safe = (r && r.ok && Array.isArray(r.filters)) ? r.filters
          : Array.isArray(r) ? r : [];
        setJiraFilters(safe);
      })
      .catch(() => { if (live) setJiraFilters([]); });
    return () => { live = false; };
  }, []);

  const save = () => {
    // Build scope object.
    let scope;
    if (scopeMode === 'filter') scope = { type: 'filter', filterId };
    else if (scopeMode === 'jql') scope = { type: 'jql', jql };
    else scope = { type: 'default' };

    // Thresholds: null when neither field is a finite number.
    const tGood  = parseFloat(threshGood);
    const tAmber = parseFloat(threshAmber);
    const thresholds = (Number.isFinite(tGood) && Number.isFinite(tAmber))
      ? { good: tGood, amber: tAmber }
      : null;

    const cfg = {
      metricId,
      title,
      scope,
      thresholds,
      display: { style: displayStyle, sparkline },
    };
    // Note: dateWindow intentionally not emitted — P1 metrics are count-snapshots with no date
    // field; the window is a P2 feature activated when date-dimensioned metrics become scope-aware.
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  // Save guard: disable when metricId absent or scope is partially filled (filter with no filterId,
  // or JQL mode with empty jql). Submitting an incomplete scope would silently configure a broken
  // gadget (T-041 P1 coherence — config must fully drive the data).
  const incompleteScope = (scopeMode === 'filter' && !filterId) || (scopeMode === 'jql' && !jql.trim());
  const saveDisabled = !metricId || incompleteScope;

  // Coerce threshold strings to numbers for preview (same logic as save()). Using raw string state
  // would break the band math in useScopedMetric/getMetric (parseFloat mismatch). null when
  // incomplete so the preview falls back to the registry thresholds.
  const previewThresholds = (() => {
    const tGood = parseFloat(threshGood);
    const tAmber = parseFloat(threshAmber);
    return (Number.isFinite(tGood) && Number.isFinite(tAmber)) ? { good: tGood, amber: tAmber } : null;
  })();

  // Live preview config — built from current state.
  const previewConfig = {
    metricId, title,
    scope: scopeMode === 'filter' ? { type: 'filter', filterId }
      : scopeMode === 'jql' ? { type: 'jql', jql }
      : { type: 'default' },
    thresholds: previewThresholds,
    display: { style: displayStyle, sparkline },
  };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 480 }}>

      {/* Metric selector */}
      <div>
        <label style={fieldLabel} htmlFor="mt-metric">Metric</label>
        <select id="mt-metric" style={inputStyle} value={metricId}
          onChange={(e) => setMetricId(e.target.value)}>
          <option value="">— select —</option>
          {(metrics || []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      {/* Title */}
      <div>
        <label style={fieldLabel} htmlFor="mt-title">Title (optional)</label>
        <input id="mt-title" style={inputStyle} value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="defaults to the metric name" />
      </div>

      {/* Scope picker — shared ScopeControl (T-042 P1 Stage 2 extraction; byte-identical DOM,
          locked by MetricTileEdit.snapshot.test.jsx). */}
      <ScopeControl
        label="Scope"
        idPrefix="mt"
        name="mt-scope"
        modes={SCOPE_MODES}
        mode={scopeMode}
        onModeChange={setScopeMode}
        jiraFilters={jiraFilters}
        filterId={filterId}
        onFilterIdChange={setFilterId}
        jql={jql}
        onJqlChange={setJql}
      />

      {/* Colour thresholds */}
      <div>
        <div style={sectionLabel}>Colour thresholds (optional)</div>
        <div style={inlineGrid}>
          <div>
            <label style={fieldLabel} htmlFor="mt-thresh-good">Target</label>
            <input id="mt-thresh-good" type="number" style={smallInput} value={threshGood}
              onChange={(e) => setThreshGood(e.target.value)} placeholder="e.g. 90" />
          </div>
          <div>
            <label style={fieldLabel} htmlFor="mt-thresh-amber">Warn</label>
            <input id="mt-thresh-amber" type="number" style={smallInput} value={threshAmber}
              onChange={(e) => setThreshAmber(e.target.value)} placeholder="e.g. 70" />
          </div>
        </div>
      </div>

      {/* Display options */}
      <div>
        <div style={sectionLabel}>Display</div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
          <label style={radioRow}>
            <input type="radio" name="mt-display" value="stat"
              checked={displayStyle === 'stat'} onChange={() => setDisplayStyle('stat')} />
            Stat
          </label>
          <label style={radioRow}>
            <input type="radio" name="mt-display" value="ring"
              checked={displayStyle === 'ring'} onChange={() => setDisplayStyle('ring')} />
            Ring
          </label>
        </div>
        <label style={checkboxRow}>
          <input type="checkbox" checked={sparkline} onChange={(e) => setSparkline(e.target.checked)} />
          Show sparkline
        </label>
      </div>

      {/* Live preview */}
      <div>
        <div style={previewLabel}>Preview</div>
        <MetricTileView config={previewConfig} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} disabled={saveDisabled} style={saveBtn(saveDisabled)}>
          {onSubmit ? 'Apply' : 'Save'}
        </button>
      </div>
    </div>
  );
}
