import React from 'react';
import { surface, intentColor } from './tokens';
import { formatValue } from './format';

export function RatioTile({ value, total, label, sublabels }) {
  const ariaLabel = `${label}: ${formatValue(value)} of ${formatValue(total)}`;

  // No-data guard: null/undefined value or total → render "—" glyph, not "0%"
  const isNoData = value == null || total == null;
  // Guard: total=0 → 0%; clamp to 100 to prevent >100% / negative dash
  const pct = isNoData ? 0 : (total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0);
  const pctText = isNoData ? formatValue(null) : formatValue(pct, { percent: true, decimals: 0 });
  const centerColor = isNoData ? surface.subtext : intentColor('link');

  // Donut ring — same dash technique as ProgressRing
  const r = 40;
  const cx = 60;
  const cy = 60;
  const circumference = 2 * Math.PI * r;
  const dash = (pct / 100) * circumference;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}
    >
      <div style={{ position: 'relative', width: 120, height: 120 }}>
        <svg width="120" height="120" aria-hidden="true">
          {/* Track circle */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={surface.border}
            strokeWidth={10}
          />
          {/* Value arc */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={intentColor('link')}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        </svg>

        {/* Centre percentage label */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ fontSize: 20, fontWeight: 700, color: centerColor, fontVariantNumeric: 'tabular-nums' }}>
            {pctText}
          </span>
        </div>
      </div>

      {/* Value / Total numerics */}
      <div style={{ display: 'flex', gap: 16, marginTop: 4 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: surface.text, fontVariantNumeric: 'tabular-nums' }}>
            <span>{formatValue(value)}</span>
          </div>
          {sublabels?.value && (
            <div style={{ fontSize: 11, color: surface.subtext }}>{sublabels.value}</div>
          )}
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: surface.subtext, fontVariantNumeric: 'tabular-nums' }}>
            <span>{formatValue(total)}</span>
          </div>
          {sublabels?.total && (
            <div style={{ fontSize: 11, color: surface.subtext }}>{sublabels.total}</div>
          )}
        </div>
      </div>
    </div>
  );
}
