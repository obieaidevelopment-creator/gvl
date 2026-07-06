import React from 'react';
import { token } from '@atlaskit/tokens';

// Shared, controlled, presentational scope/source picker (T-042 P1 Stage 2). Extracted
// behavior-preservingly from MetricTileEdit (GATE-CRITICAL reuse): the metric-tile Edit
// renders this with idPrefix='mt'/name='mt-scope' and produces byte-identical DOM (locked by
// MetricTileEdit.snapshot.test.jsx). The Report builder renders it with idPrefix='report' and
// a 'project' mode so it reuses the same scope vocabulary without duplicating it.
//
// The style objects below are copied VERBATIM from MetricTileEdit so the metric-tile render is
// byte-identical (object key order → inline-style serialization order must match exactly).
const sectionLabel = {
  fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase',
  color: token('color.text.subtlest'), marginBottom: 6,
};
const radioRow = {
  display: 'flex', alignItems: 'center', gap: 8,
  fontSize: 14, color: token('color.text'),
};
const fieldLabel = {
  display: 'block', fontSize: 12, fontWeight: 600,
  color: token('color.text.subtle'), marginBottom: 4,
};
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};

// modes: [{ value, label }] — which options to offer, in order.
//   metric-tile → default / filter / jql   ·   report source → filter / jql / project
// Controlled: parent owns mode/filterId/jql/projectKey and their setters. onProjectKeyChange is
// only needed when a 'project' mode is present.
export function ScopeControl({
  label = 'Scope',
  idPrefix,
  name,
  modes,
  mode,
  onModeChange,
  jiraFilters = [],
  filterId,
  onFilterIdChange,
  jql,
  onJqlChange,
  projectKey = '',
  onProjectKeyChange,
}) {
  return (
    <div>
      <div style={sectionLabel}>{label}</div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {modes.map((m) => (
          <label key={m.value} style={radioRow}>
            <input type="radio" name={name} value={m.value}
              checked={mode === m.value} onChange={() => onModeChange(m.value)} />
            {m.label}
          </label>
        ))}
      </div>
      {mode === 'filter' && (
        <div style={{ marginTop: 8 }}>
          <label style={fieldLabel} htmlFor={`${idPrefix}-filter-id`}>Saved filter</label>
          <select id={`${idPrefix}-filter-id`} style={inputStyle} value={filterId}
            onChange={(e) => onFilterIdChange(e.target.value)}>
            <option value="">— select —</option>
            {jiraFilters.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
      )}
      {mode === 'jql' && (
        <div style={{ marginTop: 8 }}>
          <label style={fieldLabel} htmlFor={`${idPrefix}-jql-input`}>JQL query</label>
          <textarea id={`${idPrefix}-jql-input`} style={{ ...inputStyle, resize: 'vertical', minHeight: 56 }}
            value={jql} onChange={(e) => onJqlChange(e.target.value)}
            placeholder='e.g. project=CVI AND statusCategory != Done' />
        </div>
      )}
      {mode === 'project' && (
        <div style={{ marginTop: 8 }}>
          <label style={fieldLabel} htmlFor={`${idPrefix}-project-key`}>Project key</label>
          <input id={`${idPrefix}-project-key`} style={inputStyle} value={projectKey}
            onChange={(e) => onProjectKeyChange(e.target.value)}
            placeholder='e.g. UGVL' />
        </div>
      )}
    </div>
  );
}
