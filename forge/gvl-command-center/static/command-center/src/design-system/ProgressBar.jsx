import React from 'react';
import { surface, intentColor } from './tokens';
import { formatValue } from './format';

export function ProgressBar({ value, max = 100, target, intent = 'neutral', label, mode = 'achieved' }) {
  const raw = mode === 'remaining' ? (max - value) / max : value / max;
  const pct = Math.min(1, Math.max(0, raw)) * 100;
  const targetPct = target != null ? Math.min(1, Math.max(0, target / max)) * 100 : null;

  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
      style={{ width: '100%' }}
    >
      {/* Track */}
      <div
        style={{
          position: 'relative',
          height: 8,
          borderRadius: 4,
          backgroundColor: surface.border,
          overflow: 'visible',
        }}
      >
        {/* Fill */}
        <div
          data-testid="pb-fill"
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 4,
            backgroundColor: intentColor(intent),
          }}
        />
        {/* Target tick */}
        {targetPct != null && (
          <div
            data-testid="pb-target"
            style={{
              position: 'absolute',
              top: -2,
              left: `${targetPct}%`,
              width: 2,
              height: 12,
              backgroundColor: surface.text,
              transform: 'translateX(-1px)',
            }}
          />
        )}
      </div>
      {/* Text readout */}
      <div style={{ fontSize: 11, color: surface.subtext, marginTop: 2, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {formatValue(value, { percent: false })}
        {' / '}
        {formatValue(max)}
      </div>
    </div>
  );
}
