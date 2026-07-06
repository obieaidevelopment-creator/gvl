import React from 'react';
import { token } from '@atlaskit/tokens';

// KPI card — mockup .kpi: uppercase label, a large neutral tabular value (state is
// carried by the delta chip / surrounding lozenge, not the number colour), and an
// optional delta chip + sub line. `intent` is accepted for API stability.
const DELTA = {
  up: { color: token('color.text.success'), bg: token('color.background.success'), glyph: '▲', sr: 'increase' },
  down: { color: token('color.text.danger'), bg: token('color.background.danger'), glyph: '▼', sr: 'decrease' },
};

export function KpiStat({ value, label, sub, delta, intent = 'neutral' }) {
  const d = delta ? DELTA[delta.dir] || DELTA.up : null;
  return (
    <div
      style={{
        background: token('elevation.surface'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        padding: '14px 16px',
        boxShadow: token('elevation.shadow.raised'),
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: token('color.text.subtlest'),
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 28,
          fontWeight: 600,
          lineHeight: 1.1,
          marginTop: 8,
          color: token('color.text'),
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '-0.01em',
        }}
      >
        {value}
      </div>
      {(d || sub) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          {d && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 12,
                fontWeight: 600,
                color: d.color,
                background: d.bg,
                borderRadius: 3,
                padding: '1px 6px',
              }}
            >
              <span aria-hidden="true">{d.glyph}</span>
              <span
                style={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                  whiteSpace: 'nowrap',
                }}
              >
                {d.sr}
              </span>
              <span>{delta.text}</span>
            </span>
          )}
          {sub && <span style={{ color: token('color.text.subtlest'), fontSize: 12 }}>{sub}</span>}
        </div>
      )}
    </div>
  );
}
