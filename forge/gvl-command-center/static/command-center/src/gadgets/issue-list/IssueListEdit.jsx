import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';
import { IssueListView } from './IssueListView';

const COLUMN_OPTIONS = ['status', 'assignee', 'priority', 'duedate', 'resolution'];
// Human labels — 'duedate' → 'Due date' rather than the ugly title-cased 'Duedate'.
const COLUMN_LABELS = { status: 'Status', assignee: 'Assignee', priority: 'Priority', duedate: 'Due date', resolution: 'Resolution' };

// ADS label-above form vocabulary (mockup Exhibit 3). Config, validation and submit are
// UNCHANGED; this is purely visual.
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const previewLabel = { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: token('color.text.subtlest'), marginBottom: 8 };
const checkboxRow = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: token('color.text') };
const saveBtn = (disabled) => ({
  fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  background: disabled ? token('color.background.disabled', '#091E4208') : token('color.background.brand.bold'),
  color: disabled ? token('color.text.disabled', '#A5ADBA') : token('color.text.inverse'),
});

export function IssueListEdit({ config, onSubmit }) {
  const [jql,        setJql]        = useState((config && config.jql)        || '');
  const [maxResults, setMaxResults] = useState((config && config.maxResults)  || 10);
  const [fields,     setFields]     = useState(
    (config && config.fields) || ['summary', 'status', 'assignee']
  );
  const [title,      setTitle]      = useState((config && config.title)       || '');

  const toggleField = (f) =>
    setFields(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]);

  const save = () => {
    const cfg = { jql, fields, maxResults: Number(maxResults), title };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  const previewConfig = { jql, fields, maxResults: Number(maxResults), title };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div>
        <label style={fieldLabel} htmlFor="il-jql">JQL query</label>
        <textarea
          id="il-jql"
          value={jql}
          onChange={e => setJql(e.target.value)}
          placeholder='project = UGVL AND status = "In Progress"'
          rows={3}
          style={{ ...inputStyle, fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
        />
      </div>

      <div>
        <label style={fieldLabel} htmlFor="il-max">Max results</label>
        <select id="il-max" style={inputStyle} value={maxResults} onChange={e => setMaxResults(Number(e.target.value))}>
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={20}>20</option>
          <option value={50}>50</option>
        </select>
      </div>

      <div>
        <span style={fieldLabel}>Columns</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {COLUMN_OPTIONS.map(col => (
            <label key={col} style={checkboxRow}>
              <input
                type="checkbox"
                checked={fields.includes(col)}
                onChange={() => toggleField(col)}
              />
              {COLUMN_LABELS[col] || col}
            </label>
          ))}
        </div>
      </div>

      <div>
        <label style={fieldLabel} htmlFor="il-title">Title (optional)</label>
        <input
          id="il-title"
          style={inputStyle}
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="defaults to 'Issues'"
        />
      </div>

      {jql.trim() && (
        <div>
          <div style={previewLabel}>Preview</div>
          <IssueListView config={previewConfig} />
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} disabled={!jql.trim()} style={saveBtn(!jql.trim())}>{onSubmit ? 'Apply' : 'Save'}</button>
      </div>
    </div>
  );
}
