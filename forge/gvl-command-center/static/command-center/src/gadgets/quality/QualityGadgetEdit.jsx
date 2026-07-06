import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';
import { QualityGadgetView } from './QualityGadgetView';

// ADS label-above form vocabulary (mockup Exhibit 3 `.field` / `.field__l` / `.input` / `.field__hint`).
const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: token('color.text.subtle'), marginBottom: 4 };
const inputStyle = {
  width: '100%', boxSizing: 'border-box', fontSize: 14, color: token('color.text'),
  background: token('elevation.surface'), border: `1px solid ${token('color.border.input')}`,
  borderRadius: 3, padding: '8px 10px',
};
const hint = { fontSize: 11, color: token('color.text.subtlest'), marginTop: 4 };
const sectionLabel = { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: token('color.text.subtlest') };

// Quality & SOC2 config. Deepened to the redesign's ADS form vocabulary, but deliberately exposes
// ONLY config the resolver/View actually honour — no dead controls (spec §6 / T-035 §0.7):
//   • title              → honoured by the View (heading override).
//   • showGaps / gapRows → honoured by the View (client-side slice of the offenders list).
// Intentionally OMITTED vs the mockup's illustrative panel (that panel is the *delivery* gadget,
// whose resolver is org-wide with no filter param either — so those controls aren't honoured there):
//   • filter scope / date window — the gadget follows the DASHBOARD GLOBAL filter by design (T-028);
//     soc2-coverage's JQL carries no module clause and approval/gaps are org-wide (D-020 §b), so a
//     per-gadget override would move neither the gauge nor the gaps list, and wiring one would change
//     the T-028 path we must keep intact. Shown as a read-only note, not an input.
//   • colour thresholds — registry-owned (good:95 / amber:80 / target:100), band computed server-side
//     with no payload override; an editable input would be dead. Shown as a read-only legend.
export function QualityGadgetEdit({ config, onSubmit }) {
  const [title, setTitle] = useState((config && config.title) || '');
  const [showGaps, setShowGaps] = useState(!(config && config.showGaps === false));
  const [gapRows, setGapRows] = useState(String((config && config.gapRows) ?? 5));

  const rows = Math.max(0, Math.min(50, Number(gapRows) || 0));
  const previewConfig = { title, showGaps, gapRows: rows };
  const save = () => {
    const cfg = { title, showGaps, gapRows: rows };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
      <div>
        <label style={fieldLabel} htmlFor="q-title">Gadget title</label>
        <input id="q-title" style={inputStyle} value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="Quality & SOC2" />
        <div style={hint}>Optional — defaults to “Quality &amp; SOC2”.</div>
      </div>

      <div>
        <span style={fieldLabel}>SOC2 gap list</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: token('color.text') }}>
          <input type="checkbox" checked={showGaps} onChange={(e) => setShowGaps(e.target.checked)} />
          Show the open-gap offenders list
        </label>
        {showGaps && (
          <div style={{ marginTop: 8 }}>
            <label style={fieldLabel} htmlFor="q-rows">Rows</label>
            <input id="q-rows" type="number" min="0" max="50" style={{ ...inputStyle, width: 90 }}
              value={gapRows} onChange={(e) => setGapRows(e.target.value)} />
            <div style={hint}>Caps how many gaps are listed (server returns up to 50).</div>
          </div>
        )}
      </div>

      <div>
        <span style={fieldLabel}>Filter scope</span>
        <div style={hint} role="note">
          Defect ratio by module follows the dashboard’s global module &amp; date filter. SOC2 approval
          coverage and the open-gap list are organisation-wide (governance metrics, D-020).
        </div>
      </div>

      <div>
        <span style={fieldLabel}>Coverage thresholds</span>
        <div style={hint} role="note">
          On&nbsp;target ≥ 95% · Caution 80–94% · At&nbsp;risk &lt; 80% · target 100%. Managed centrally in
          the shared metric registry — the gauge colour comes with the metric.
        </div>
      </div>

      <div>
        <div style={{ ...sectionLabel, marginBottom: 8 }}>Preview</div>
        <QualityGadgetView config={previewConfig} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={save}
          style={{ fontSize: 14, fontWeight: 500, border: 0, borderRadius: 3, padding: '7px 14px',
            cursor: 'pointer', background: token('color.background.brand.bold'), color: token('color.text.inverse') }}>
          {onSubmit ? 'Apply' : 'Save'}
        </button>
      </div>
    </div>
  );
}
