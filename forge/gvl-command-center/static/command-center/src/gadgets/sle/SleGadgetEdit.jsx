import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';
import { SleGadgetView } from './SleGadgetView';
import { SLE_DEFAULT_TARGET } from './format';

// ADS label-above form vocabulary (mockup Exhibit 3). SLE config: an optional title + the SLE
// TARGET (confidence % and day budget). The target is a Q-011 stakeholder placeholder — shipped
// with a sensible default (85% within 14 days) and configurable here. State/validation/submit
// are UNCHANGED; this is purely visual.
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const previewLabel = { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: token('color.text.subtlest'), marginBottom: 8 };
const saveBtn = { fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px', cursor: 'pointer', background: token('color.background.brand.bold'), color: token('color.text.inverse') };

export function SleGadgetEdit({ config, onSubmit }) {
  const [title, setTitle] = useState((config && config.title) || '');
  const [targetPct, setTargetPct] = useState(String((config && config.targetPct) || SLE_DEFAULT_TARGET.targetPct));
  const [targetDays, setTargetDays] = useState(String((config && config.targetDays) || SLE_DEFAULT_TARGET.targetDays));

  const previewConfig = { title, targetPct: Number(targetPct), targetDays: Number(targetDays) };
  const save = () => {
    const cfg = { title, targetPct: Number(targetPct), targetDays: Number(targetDays) };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div>
        <label style={fieldLabel} htmlFor="sle-title">Title (optional)</label>
        <input id="sle-title" style={inputStyle} value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="defaults to Service Level Expectation" />
      </div>
      <div>
        <label style={fieldLabel} htmlFor="sle-pct">Target — % of items</label>
        <input id="sle-pct" type="number" min="1" max="100" style={{ ...inputStyle, width: 140 }}
          value={targetPct} onChange={(e) => setTargetPct(e.target.value)} />
      </div>
      <div>
        <label style={fieldLabel} htmlFor="sle-days">within (days)</label>
        <input id="sle-days" type="number" min="1" style={{ ...inputStyle, width: 140 }}
          value={targetDays} onChange={(e) => setTargetDays(e.target.value)} />
      </div>
      <div>
        <div style={previewLabel}>Preview</div>
        <SleGadgetView config={previewConfig} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} style={saveBtn}>{onSubmit ? 'Apply' : 'Save'}</button>
      </div>
    </div>
  );
}
