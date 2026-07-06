import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';

// Minimal edit config for the Abandoned Work gadget — only the title is user-editable.
// Thresholds are set by the platform-engineer via the abandoned config (storage:app);
// no write resolver is exposed here (D-016/T-021 read-only). ADS label-above form
// vocabulary (mockup Exhibit 3). The form / onSubmit contract is UNCHANGED; purely visual.
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input', '#8590A2')}`,
  borderRadius: 3, padding: '8px 10px',
};
const hint = { fontSize: 11, color: token('color.text.subtlest'), marginTop: 4 };
const saveBtn = { fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px', cursor: 'pointer', background: token('color.background.brand.bold'), color: token('color.text.inverse') };

export function AbandonedGadgetEdit({ config, onSubmit }) {
  const [title, setTitle] = useState((config && config.title) || '');

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); const cfg = { title }; if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); } }}
      style={{ display: 'grid', gap: 16, maxWidth: 420 }}
    >
      <div>
        <label style={fieldLabel} htmlFor="abandoned-title">Gadget title</label>
        <input
          id="abandoned-title"
          type="text"
          style={inputStyle}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Abandoned Work"
        />
        <div style={hint}>Optional — defaults to “Abandoned Work”.</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" style={saveBtn}>{onSubmit ? 'Apply' : 'Save'}</button>
      </div>
    </form>
  );
}
