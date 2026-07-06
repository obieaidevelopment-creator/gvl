import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { view } from '@forge/bridge';
import { HoursGadgetView } from './HoursGadgetView';

// Hours Edit (T-035). The resolver honours exactly ONE piece of per-gadget config — the title
// override (the View reads config.title). Module scope is driven by the dashboard-wide global
// filter (T-028), NOT per-gadget config; and hours have no date/grouping dimension the resolver
// honours (buildQueries hours = module clause only — timespent is cumulative, so a date window
// does not narrow it). Rather than ship dead date/grouping/override controls, scope is surfaced
// as honest read-only context. ADS field styling: label-above, hint below (mockup Exhibit 3).

const Field = ({ label, hint, children }) => (
  <div style={{ marginBottom: 16 }}>
    <label
      style={{
        display: 'block',
        fontSize: 12,
        fontWeight: 600,
        color: token('color.text.subtle'),
        marginBottom: 4,
      }}
    >
      {label}
    </label>
    {children}
    {hint ? (
      <div style={{ fontSize: 11, color: token('color.text.subtlest'), marginTop: 4, lineHeight: 1.4 }}>
        {hint}
      </div>
    ) : null}
  </div>
);

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  fontSize: 14,
  color: token('color.text'),
  background: token('elevation.surface'),
  border: `1px solid ${token('color.border')}`,
  borderRadius: 3,
  padding: '8px 10px',
};

export function HoursGadgetEdit({ config, onSubmit }) {
  const [title, setTitle] = useState((config && config.title) || '');
  const save = () => {
    const cfg = { title };
    if (onSubmit) { onSubmit(cfg); } else { view.submit(cfg); }
  };

  return (
    <div style={{ display: 'grid', gap: 4, maxWidth: 420 }}>
      <div style={{ marginBottom: 4 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: token('color.text.subtlest'),
          }}
        >
          Configure gadget
        </div>
        <div style={{ fontSize: 16, fontWeight: 600, color: token('color.text'), marginTop: 2 }}>
          Hours logged
        </div>
      </div>

      <Field label="Gadget title" hint="Defaults to “Hours logged” when left blank.">
        <input
          style={inputStyle}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Hours logged"
        />
      </Field>

      <Field
        label="Filter scope"
        hint="Hours honour the dashboard’s global module filter. Logged hours are cumulative, so the date filter does not narrow them."
      >
        <div
          style={{
            fontSize: 13,
            color: token('color.text.subtle'),
            background: token('elevation.surface.sunken'),
            border: `1px solid ${token('color.border')}`,
            borderRadius: 6,
            padding: '8px 10px',
          }}
        >
          Follows the dashboard module filter
        </div>
      </Field>

      <div style={{ marginBottom: 12 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            color: token('color.text.subtlest'),
            marginBottom: 8,
          }}
        >
          Preview
        </div>
        <HoursGadgetView config={{ title }} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={save}
          style={{
            fontSize: 14,
            fontWeight: 500,
            color: token('color.text.inverse'),
            background: token('color.background.brand.bold'),
            border: 0,
            borderRadius: 3,
            padding: '7px 14px',
            cursor: 'pointer',
          }}
        >
          {onSubmit ? 'Apply' : 'Save'}
        </button>
      </div>
    </div>
  );
}
