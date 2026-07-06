import React from 'react';
import { surface, intentColor } from './tokens';
import { formatValue } from './format';

export function BulletChart({
  value,
  target,
  max,
  zones,
  label,
  intent = 'link',
  width = 200,
  height = 40,
}) {
  const effectiveMax = max != null ? max : (Number.isFinite(target) ? target * 1.5 : 100);
  const ariaLabel = `${label}: ${formatValue(value)}, target ${formatValue(target)}`;

  const xScale = (v) => Math.min(1, Math.max(0, v / effectiveMax)) * width;

  const valueW = xScale(value);
  const targetX = Number.isFinite(target) ? xScale(target) : null;

  // Value bar occupies middle third of height
  const barH = Math.round(height / 3);
  const barY = Math.round((height - barH) / 2);

  // Zone bands (cumulative, low→high) — faint qualitative background
  const renderZones = () => {
    if (!zones || zones.length === 0) return null;
    let prevX = 0;
    return zones.map((zone, i) => {
      const bandX = xScale(zone.upTo);
      const bandW = bandX - prevX;
      const color = intentColor(zone.intent);
      const el = (
        <rect
          key={i}
          data-testid="bc-range"
          x={prevX}
          y={0}
          width={bandW}
          height={height}
          fill={color}
          opacity={0.16}
        />
      );
      prevX = bandX;
      return el;
    });
  };

  return (
    <div role="img" aria-label={ariaLabel}>
      <svg width={width} height={height} aria-hidden="true">
        {/* Background track */}
        <rect x={0} y={0} width={width} height={height} fill={surface.border} opacity={0.3} />

        {/* Qualitative zone bands */}
        {renderZones()}

        {/* Value bar — the emphasized (current) measure */}
        <rect
          data-testid="bc-value"
          x={0}
          y={barY}
          width={valueW}
          height={barH}
          rx={Math.min(2, barH / 2)}
          fill={intentColor(intent)}
        />

        {/* Baseline */}
        <line
          x1={0}
          y1={height}
          x2={width}
          y2={height}
          stroke={surface.border}
          strokeWidth={1}
        />

        {/* Target tick — omitted when target is absent/non-finite */}
        {targetX != null && (
          <line
            data-testid="bc-target"
            x1={targetX}
            y1={0}
            x2={targetX}
            y2={height}
            stroke={surface.text}
            strokeWidth={2}
          />
        )}
      </svg>

      {/* Text label */}
      <div style={{ fontSize: 11, color: surface.subtext, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
        <span>{formatValue(value)}</span>
        {' / '}
        <span>{label}</span>
      </div>
    </div>
  );
}
