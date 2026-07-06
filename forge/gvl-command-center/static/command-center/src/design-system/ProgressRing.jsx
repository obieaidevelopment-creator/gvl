import React from 'react';
import { token } from '@atlaskit/tokens';
import { surface } from './tokens';

// Conic "bold" hue for the filled arc — matches the mockup `.ring`, which fills the disc
// with the semantic bold colour up to `pct%` and leaves the remainder in `color.border`.
// State is carried by the ring colour, so the centred % stays neutral (§3).
const RING_BOLD = {
  success: token('color.chart.success.bold'),
  warning: token('color.chart.orange.bold'),
  danger: token('color.chart.danger.bold'),
  link: token('color.chart.blue.bold'),
  neutral: token('color.text.subtle'),
};

export function ProgressRing({ pct, label, intent = 'neutral' }) {
  // Honesty gap is documented + caller-side: a non-finite pct renders a confident 0%.
  const n = Number.isFinite(pct) ? pct : 0;
  const clamped = Math.max(0, Math.min(100, Math.round(n)));
  const bold = RING_BOLD[intent] || RING_BOLD.neutral;
  const track = surface.border;

  return (
    <div
      role="img"
      aria-label={`${label}: ${clamped}%`}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        margin: '8px auto',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 112,
          height: 112,
          borderRadius: '50%',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: `conic-gradient(${bold} 0 ${clamped}%, ${track} ${clamped}% 100%)`,
        }}
      >
        <div
          style={{
            width: 82,
            height: 82,
            borderRadius: '50%',
            background: token('elevation.surface'),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              fontSize: 24,
              fontWeight: 600,
              letterSpacing: '-0.02em',
              color: surface.text,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {clamped}%
          </div>
          {label && (
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: token('color.text.subtlest'),
              }}
            >
              {label}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
