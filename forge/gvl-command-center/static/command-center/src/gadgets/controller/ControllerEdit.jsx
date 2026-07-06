import React from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';

// The GVL Dashboard Filter controller has no per-gadget configuration — this panel is purely
// informational. Submit contract is UNCHANGED (view.submit({}) via the "Done" button); the ADS
// label-above styling (mockup Exhibit 3) is purely visual.
const saveBtn = { fontSize: 14, fontWeight: 600, border: 0, borderRadius: 3, padding: '8px 14px', cursor: 'pointer', background: token('color.background.brand.bold'), color: token('color.text.inverse') };

export function ControllerEdit({ onSubmit }) {
  const handleDone = () => {
    const cfg = {};
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };
  return (
    <div style={{ fontSize: 14, padding: 16, maxWidth: 380, color: token('color.text') }}>
      <p style={{ marginTop: 0, marginBottom: 12 }}>
        The <strong>GVL Dashboard Filter</strong> has no per-gadget configuration.
      </p>
      <p style={{ marginBottom: 16, color: token('color.text.subtle') }}>
        Use the control on the gadget itself to set the module filter. The module-aware GVL
        gadgets (lead time, on-time %) apply it on their next load; the organisation-wide
        gadgets ignore it.
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={handleDone} style={saveBtn}>Done</button>
      </div>
    </div>
  );
}
