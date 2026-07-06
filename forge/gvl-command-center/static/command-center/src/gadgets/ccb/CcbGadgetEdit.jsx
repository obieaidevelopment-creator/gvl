import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';
import { CcbGadgetView } from './CcbGadgetView';

// ADS label-above form vocabulary (mockup Exhibit 3). CCB/Release is a fixed composite —
// optional title override only. Live preview + submit are UNCHANGED; this is purely visual.
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const hint = { fontSize: 11, color: token('color.text.subtlest'), marginTop: 4 };
const previewLabel = { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: token('color.text.subtlest'), marginBottom: 8 };
const saveBtn = { fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px', cursor: 'pointer', background: token('color.background.brand.bold'), color: token('color.text.inverse') };

export function CcbGadgetEdit({ config, onSubmit }) {
  const [title, setTitle] = useState((config && config.title) || '');
  const save = () => {
    const cfg = { title };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };
  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div>
        <label style={fieldLabel} htmlFor="ccb-title">Gadget title</label>
        <input id="ccb-title" style={inputStyle} value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="CCB / Release" />
        <div style={hint}>Optional — defaults to “CCB / Release”.</div>
      </div>
      <div>
        <div style={previewLabel}>Preview</div>
        <CcbGadgetView config={{ title }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save} style={saveBtn}>{onSubmit ? 'Apply' : 'Save'}</button>
      </div>
    </div>
  );
}
