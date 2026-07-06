import React, { useEffect, useState } from 'react';
import { token } from '@atlaskit/tokens';
import { invoke, view } from '@forge/bridge';
import { ScopeControl } from '../shared/ScopeControl';
import { ReportView } from './ReportView';

// ── ADS label-above form vocabulary (mockup Exhibit 3) — copied from MetricTileEdit so the
// Report builder reads native-light identical to the KPI/chart Edit panels. ────────────────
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
const radioRow = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: token('color.text') };
const sectionLabel = {
  fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase',
  color: token('color.text.subtlest'), marginBottom: 6,
};
const inlineGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };
const saveBtn = (disabled) => ({
  fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  background: disabled ? token('color.background.disabled', '#091E4208') : token('color.background.brand.bold'),
  color: disabled ? token('color.text.disabled', '#A5ADBA') : token('color.text.inverse'),
});

const SOURCE_MODES = [
  { value: 'filter', label: 'Saved filter' },
  { value: 'jql', label: 'JQL' },
  { value: 'project', label: 'Project' },
];
const AGGS = [
  { value: 'count', label: 'Count' },
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Minimum' },
  { value: 'max', label: 'Maximum' },
  { value: 'countDistinct', label: 'Distinct count' },
];
// T-042 P1b — the common Jira system date fields for the "Over time" group-by. These are always
// available (no field-catalog scope needed), so they double as the date-field picker options.
const DATE_FIELDS = [
  { id: 'created', name: 'Created' },
  { id: 'updated', name: 'Updated' },
  { id: 'resolutiondate', name: 'Resolved' },
  { id: 'duedate', name: 'Due date' },
];
// sum/avg/min/max reduce over a numeric field; count needs none; countDistinct works on any field.
const needsField = (agg) => agg !== 'count';
const numericOnlyAgg = (agg) => agg === 'sum' || agg === 'avg' || agg === 'min' || agg === 'max';

function parseSource(source) {
  if (source && source.type === 'jql') return { mode: 'jql', filterId: '', jql: source.jql || '', projectKey: '' };
  if (source && source.type === 'project') return { mode: 'project', filterId: '', jql: '', projectKey: source.projectKey || '' };
  if (source && source.type === 'filter') return { mode: 'filter', filterId: source.filterId || '', jql: '', projectKey: '' };
  return { mode: 'filter', filterId: '', jql: '', projectKey: '' };
}

// A field picker that degrades to a manual field-id input when the field catalog is scope-blocked
// (Q-026): listFields returns { ok:false } → fields is null → the user types the field id.
function FieldPicker({ id, label, value, onChange, fields, numericOnly }) {
  if (Array.isArray(fields)) {
    const opts = numericOnly ? fields.filter((f) => f.aggregatable) : fields;
    return (
      <div>
        <label style={fieldLabel} htmlFor={id}>{label}</label>
        <select id={id} style={inputStyle} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">— select —</option>
          {opts.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </div>
    );
  }
  return (
    <div>
      <label style={fieldLabel} htmlFor={id}>{label} id</label>
      <input id={id} style={inputStyle} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. story_points" />
    </div>
  );
}

// ReportBuilder — the Report gadget Edit panel (§4.6). Replaces the metricId dropdown with a
// progressive Source → Measure → Dimension → Visualization → options composer, a live ReportView
// preview, and the T-040 onSubmit ?? view.submit save invariant. Reuses the shared ScopeControl
// (GATE-CRITICAL) for Source. The visualization control is constrained by the resulting shape:
// 0 dimensions → scalar (KPI stat/ring); 1 dimension → series (bar/line/pie).
export function ReportBuilder({ config, onSubmit }) {
  const initSource = parseSource(config && config.source);
  const initDims = (config && Array.isArray(config.dimensions)) ? config.dimensions : [];
  const initDim = initDims[0] || null;
  const initDim2 = initDims[1] || null;
  const initViz = (config && config.viz) || {};

  const [name, setName] = useState((config && config.name) || '');

  // Source
  const [sourceMode, setSourceMode] = useState(initSource.mode);
  const [filterId, setFilterId] = useState(initSource.filterId);
  const [jql, setJql] = useState(initSource.jql);
  const [projectKey, setProjectKey] = useState(initSource.projectKey);

  // Measure
  const [agg, setAgg] = useState((config && config.measure && config.measure.agg) || 'count');
  const [measureField, setMeasureField] = useState((config && config.measure && config.measure.field) || '');

  // Dimension (0–1 in the spine). A dimension is EITHER a field group-by (kind:'field') OR a
  // time-bucket series (kind:'date', T-042 P1b) — never both; `groupMode` toggles which.
  const initDimIsDate = !!(initDim && initDim.kind === 'date');
  const [groupMode, setGroupMode] = useState(initDimIsDate ? 'time' : 'field');
  const [dimField, setDimField] = useState(initDim && !initDimIsDate ? initDim.field : '');
  const [topN, setTopN] = useState(initDim && initDim.limit != null ? String(initDim.limit) : '');
  // 2nd "Then by" field dim (T-042 P1c) → a field×field MATRIX. Field-kind only; a date 2nd dim is
  // Path-2 (not this slice) and is barred by the time↔2nd-dim mutual exclusion below.
  const [dim2Field, setDim2Field] = useState(initDim2 && initDim2.kind === 'field' ? initDim2.field : '');
  // Time-dimension controls (over-time mode)
  const [dateField, setDateField] = useState(initDimIsDate ? initDim.field : '');
  const [bucket, setBucket] = useState(initDimIsDate && initDim.bucket === 'month' ? 'month' : 'week');
  const [windowsN, setWindowsN] = useState(initDimIsDate && initDim.windows != null ? String(initDim.windows) : '10');

  // Visualization (kept per-shape so an out-of-shape viz can never be emitted)
  const [vizScalar, setVizScalar] = useState(
    initViz.type === 'kpi' && initViz.options && initViz.options.display === 'ring' ? 'ring' : 'stat'
  );
  const [vizSeries, setVizSeries] = useState(
    initViz.type === 'line' || initViz.type === 'pie' ? initViz.type : 'bar'
  );
  const [vizMatrix, setVizMatrix] = useState(initViz.type === 'stacked-bar' ? 'stacked-bar' : 'pivot');

  // Options
  const [threshGood, setThreshGood] = useState(
    config && config.thresholds && config.thresholds.good != null ? String(config.thresholds.good) : ''
  );
  const [threshAmber, setThreshAmber] = useState(
    config && config.thresholds && config.thresholds.amber != null ? String(config.thresholds.amber) : ''
  );
  const [target, setTarget] = useState(config && config.target != null ? String(config.target) : '');

  // Catalogs
  const [jiraFilters, setJiraFilters] = useState([]);
  const [fields, setFields] = useState(null); // array = catalog available; null = scope-blocked (manual)

  useEffect(() => {
    let live = true;
    invoke('listJiraFilters')
      .then((r) => {
        if (!live) return;
        const safe = (r && r.ok && Array.isArray(r.filters)) ? r.filters : Array.isArray(r) ? r : [];
        setJiraFilters(safe);
      })
      .catch(() => { if (live) setJiraFilters([]); });
    invoke('listFields')
      .then((r) => {
        if (!live) return;
        setFields(r && r.ok && Array.isArray(r.fields) ? r.fields : null);
      })
      .catch(() => { if (live) setFields(null); });
    return () => { live = false; };
  }, []);

  // The first field group-by is chosen (field mode). A 2nd field dim promotes the shape to MATRIX.
  const firstDimChosen = groupMode === 'field' && !!dimField;
  const dim2Active = firstDimChosen && !!dim2Field;
  // Shape: two field dims → matrix; one dim (field or time) → series; otherwise scalar.
  const shape = dim2Active
    ? 'matrix'
    : ((groupMode === 'time' ? dateField : dimField) ? 'series' : 'scalar');

  // Switching to over-time defaults the chart to a line (line-over-TIME); keep the current
  // series viz when returning to field mode so an existing choice is not clobbered. Over-time is
  // mutually exclusive with a 2nd field dim (the builder half of the Path-2 guard) — switching to
  // time clears any 2nd dim so a [time, field] combo can never be emitted.
  const chooseGroupMode = (m) => {
    setGroupMode(m);
    if (m === 'time') { setVizSeries('line'); setDim2Field(''); }
  };

  const buildSource = () => {
    if (sourceMode === 'jql') return { type: 'jql', jql };
    if (sourceMode === 'project') return { type: 'project', projectKey };
    return { type: 'filter', filterId };
  };
  const buildMeasure = () => (needsField(agg) ? { agg, field: measureField } : { agg });
  const buildDimensions = () => {
    if (groupMode === 'time') {
      if (!dateField) return [];
      const n = parseInt(windowsN, 10);
      return [{ field: dateField, kind: 'date', bucket, windows: Number.isInteger(n) && n > 0 ? n : 10 }];
    }
    if (!dimField) return [];
    const d = { field: dimField, kind: 'field' };
    const n = parseInt(topN, 10);
    if (Number.isInteger(n) && n > 0) d.limit = n;
    const out = [d];
    // A 2nd field dim → a field×field matrix. Never emitted in time mode (chooseGroupMode clears it).
    if (dim2Field) out.push({ field: dim2Field, kind: 'field' });
    return out;
  };
  // A Ring is honest only as progress toward a target (ReportView renders pct = value/target).
  // Without a target a ring would misread a raw scalar as a full "100%", so force stat — the
  // radio below is disabled with a hint when no target is set. buildViz forces stat regardless
  // of radio state so a targetless ring can never be emitted.
  const buildViz = () => {
    if (shape === 'matrix') return { type: vizMatrix }; // 'pivot' | 'stacked-bar'
    if (shape !== 'scalar') return { type: vizSeries };
    const display = vizScalar === 'ring' && buildTarget() != null ? 'ring' : 'stat';
    return { type: 'kpi', options: { display } };
  };
  const buildThresholds = () => {
    const g = parseFloat(threshGood);
    const a = parseFloat(threshAmber);
    if (!Number.isFinite(g) || !Number.isFinite(a)) return null;
    // Infer direction from the good/amber ordering — the registry's own convention
    // ({good:95,amber:80}→'higher'; {good:5,amber:15}→'lower'). Without it band() returns
    // null and the shipped Target/Warn control never colours (the dead-control bug).
    return { good: g, amber: a, direction: g >= a ? 'higher' : 'lower' };
  };
  const buildTarget = () => {
    const t = parseFloat(target);
    return Number.isFinite(t) ? t : null;
  };

  const reportDef = {
    name,
    source: buildSource(),
    measure: buildMeasure(),
    dimensions: buildDimensions(),
    viz: buildViz(),
    thresholds: buildThresholds(),
    target: buildTarget(),
  };

  const incompleteSource =
    (sourceMode === 'filter' && !filterId) ||
    (sourceMode === 'jql' && !jql.trim()) ||
    (sourceMode === 'project' && !projectKey.trim());
  const incompleteMeasure = needsField(agg) && !String(measureField).trim();
  const saveDisabled = incompleteSource || incompleteMeasure;

  // Ring gating: a ring needs a target to be a meaningful percent. Disable the radio (keep it
  // visible + hinted) and treat the effective scalar viz as 'stat' until a target is entered.
  const ringAllowed = buildTarget() != null;
  const effectiveScalarViz = vizScalar === 'ring' && ringAllowed ? 'ring' : 'stat';

  const save = () => {
    if (onSubmit) onSubmit(reportDef); else view.submit(reportDef);
  };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 480 }}>

      {/* Title */}
      <div>
        <label style={fieldLabel} htmlFor="report-name">Title (optional)</label>
        <input id="report-name" style={inputStyle} value={name}
          onChange={(e) => setName(e.target.value)} placeholder="e.g. Open issues by type" />
      </div>

      {/* Source — shared ScopeControl (filter / JQL / project) */}
      <ScopeControl
        label="Source"
        idPrefix="report"
        name="report-source"
        modes={SOURCE_MODES}
        mode={sourceMode}
        onModeChange={setSourceMode}
        jiraFilters={jiraFilters}
        filterId={filterId}
        onFilterIdChange={setFilterId}
        jql={jql}
        onJqlChange={setJql}
        projectKey={projectKey}
        onProjectKeyChange={setProjectKey}
      />

      {/* Measure */}
      <div>
        <div style={sectionLabel}>Measure</div>
        <div style={inlineGrid}>
          <div>
            <label style={fieldLabel} htmlFor="report-agg">Aggregation</label>
            <select id="report-agg" style={inputStyle} value={agg}
              onChange={(e) => setAgg(e.target.value)}>
              {AGGS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </div>
          {needsField(agg) && (
            <FieldPicker id="report-measure-field" label="Field" value={measureField}
              onChange={setMeasureField} fields={fields} numericOnly={numericOnlyAgg(agg)} />
          )}
        </div>
      </div>

      {/* Dimension (0–1) — a field group-by OR a time-bucket series (T-042 P1b) */}
      <div>
        <div style={sectionLabel}>Group by (optional)</div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
          <label style={radioRow}>
            <input type="radio" name="report-groupby-mode" value="field"
              checked={groupMode === 'field'} onChange={() => chooseGroupMode('field')} />
            By field
          </label>
          <label style={{ ...radioRow, color: dim2Field ? token('color.text.disabled', '#A5ADBA') : radioRow.color }}>
            <input type="radio" name="report-groupby-mode" value="time"
              checked={groupMode === 'time'} disabled={!!dim2Field}
              onChange={() => chooseGroupMode('time')} />
            Over time
          </label>
          {dim2Field && (
            <span style={{ fontSize: 12, color: token('color.text.subtlest') }}>Clear the 2nd field to use over-time</span>
          )}
        </div>
        {groupMode === 'field' ? (
          <>
            <FieldPicker id="report-dim-field" label="Group by" value={dimField}
              onChange={setDimField} fields={fields} numericOnly={false} />
            {firstDimChosen && (
              <>
                <div style={{ marginTop: 8 }}>
                  <label style={fieldLabel} htmlFor="report-topn">Top N (optional)</label>
                  <input id="report-topn" type="number" style={smallInput} value={topN}
                    onChange={(e) => setTopN(e.target.value)} placeholder="e.g. 10" />
                </div>
                {/* 2nd field dim → a field×field matrix (pivot / stacked bar). */}
                <div style={{ marginTop: 8 }}>
                  <FieldPicker id="report-dim2-field" label="Then by (optional)" value={dim2Field}
                    onChange={setDim2Field} fields={fields} numericOnly={false} />
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <FieldPicker id="report-date-field" label="Date field" value={dateField}
              onChange={setDateField} fields={DATE_FIELDS} numericOnly={false} />
            <div style={{ marginTop: 8, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label style={radioRow}>
                <input type="radio" name="report-bucket" value="week"
                  checked={bucket === 'week'} onChange={() => setBucket('week')} />
                Week
              </label>
              <label style={radioRow}>
                <input type="radio" name="report-bucket" value="month"
                  checked={bucket === 'month'} onChange={() => setBucket('month')} />
                Month
              </label>
            </div>
            <div style={{ marginTop: 8 }}>
              <label style={fieldLabel} htmlFor="report-windows">Windows (N)</label>
              <input id="report-windows" type="number" style={smallInput} value={windowsN}
                onChange={(e) => setWindowsN(e.target.value)} placeholder="e.g. 10" />
            </div>
          </>
        )}
      </div>

      {/* Visualization — constrained by the resulting shape */}
      <div>
        <div style={sectionLabel}>Visualization</div>
        {shape === 'scalar' ? (
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={radioRow}>
              <input type="radio" name="report-viz-scalar" value="stat"
                checked={effectiveScalarViz === 'stat'} onChange={() => setVizScalar('stat')} />
              Stat
            </label>
            <label style={{ ...radioRow, color: ringAllowed ? radioRow.color : token('color.text.disabled', '#A5ADBA') }}>
              <input type="radio" name="report-viz-scalar" value="ring"
                checked={effectiveScalarViz === 'ring'} disabled={!ringAllowed}
                onChange={() => setVizScalar('ring')} />
              Ring
            </label>
            {!ringAllowed && (
              <span style={{ fontSize: 12, color: token('color.text.subtlest') }}>Ring needs a target</span>
            )}
          </div>
        ) : shape === 'matrix' ? (
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={radioRow}>
              <input type="radio" name="report-viz-matrix" value="pivot"
                checked={vizMatrix === 'pivot'} onChange={() => setVizMatrix('pivot')} />
              Pivot table
            </label>
            <label style={radioRow}>
              <input type="radio" name="report-viz-matrix" value="stacked-bar"
                checked={vizMatrix === 'stacked-bar'} onChange={() => setVizMatrix('stacked-bar')} />
              Stacked bar
            </label>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={radioRow}>
              <input type="radio" name="report-viz-series" value="bar"
                checked={vizSeries === 'bar'} onChange={() => setVizSeries('bar')} />
              Bar
            </label>
            <label style={radioRow}>
              <input type="radio" name="report-viz-series" value="line"
                checked={vizSeries === 'line'} onChange={() => setVizSeries('line')} />
              Line
            </label>
            <label style={radioRow}>
              <input type="radio" name="report-viz-series" value="pie"
                checked={vizSeries === 'pie'} onChange={() => setVizSeries('pie')} />
              Pie
            </label>
          </div>
        )}
      </div>

      {/* Colour thresholds (optional) */}
      <div>
        <div style={sectionLabel}>Colour thresholds (optional)</div>
        <div style={inlineGrid}>
          <div>
            <label style={fieldLabel} htmlFor="report-thresh-good">Target</label>
            <input id="report-thresh-good" type="number" style={smallInput} value={threshGood}
              onChange={(e) => setThreshGood(e.target.value)} placeholder="e.g. 90" />
          </div>
          <div>
            <label style={fieldLabel} htmlFor="report-thresh-amber">Warn</label>
            <input id="report-thresh-amber" type="number" style={smallInput} value={threshAmber}
              onChange={(e) => setThreshAmber(e.target.value)} placeholder="e.g. 70" />
          </div>
        </div>
        <div style={{ marginTop: 8 }}>
          <label style={fieldLabel} htmlFor="report-target">Target line (optional)</label>
          <input id="report-target" type="number" style={smallInput} value={target}
            onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 100" />
        </div>
      </div>

      {/* Live preview */}
      <div>
        <div style={previewLabel}>Preview</div>
        {saveDisabled
          ? <div style={{ fontSize: 13, color: token('color.text.subtlest') }}>Complete the source and measure to preview.</div>
          : <ReportView config={reportDef} />}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} disabled={saveDisabled} style={saveBtn(saveDisabled)}>
          {onSubmit ? 'Apply' : 'Save'}
        </button>
      </div>
    </div>
  );
}
