import React from 'react';
import { token } from '@atlaskit/tokens';
import { intentColor, surface } from './tokens';

// Series bars use the chart-blue token; the current (last) bar is emphasized
// to the intent colour (default 'link' → color.link), matching the mockup's
// throughput treatment. Colour is sourced from token(), never hardcoded hex.
const CHART_BAR = token('color.chart.blue.bold');

export function MiniBar({
  data = [],
  intent = 'link',
  width = 80,
  height = 20,
  label = 'values',
}) {
  const emphasis = intentColor(intent);
  const first = data[0];
  const last = data[data.length - 1];
  const direction = data.length >= 2 ? (last >= first ? 'up' : 'down') : 'flat';
  const ariaLabel = `${label}: ${data.length} bars, ${direction}`;

  const maxVal = data.length > 0 ? Math.max(...data) : 1;
  const gap = 1;
  const barW = data.length > 0
    ? Math.max(1, (width - gap * (data.length - 1)) / data.length)
    : 0;
  const lastIndex = data.length - 1;

  return (
    <div role="img" aria-label={ariaLabel}>
      <svg width={width} height={height} aria-hidden="true">
        {/* Faint dashed gridlines — only at full chart scale, invisible when mini */}
        {height >= 60 && data.length > 0 && [0.33, 0.66].map((f, i) => (
          <line
            key={`grid-${i}`}
            x1={0}
            y1={height * f}
            x2={width}
            y2={height * f}
            stroke={surface.border}
            strokeWidth={1}
            strokeDasharray="2 3"
            opacity={0.7}
          />
        ))}
        {data.map((v, i) => {
          const h = (v / maxVal) * height;
          const x = i * (barW + gap);
          const isLast = i === lastIndex;
          return (
            <rect
              key={i}
              x={x}
              y={height - h}
              width={barW}
              height={h}
              rx={Math.min(1.5, barW / 2)}
              fill={isLast ? emphasis : CHART_BAR}
            />
          );
        })}
        {/* Baseline */}
        {data.length > 0 && (
          <line
            x1={0}
            y1={height}
            x2={width}
            y2={height}
            stroke={surface.border}
            strokeWidth={1}
          />
        )}
      </svg>
    </div>
  );
}
