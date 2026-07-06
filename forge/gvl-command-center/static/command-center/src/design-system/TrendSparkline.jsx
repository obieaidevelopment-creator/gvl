import React from 'react';
import { token } from '@atlaskit/tokens';
import { intentColor, surface } from './tokens';

// Bar variant reuses the chart-blue series token with the last bar emphasized
// to the intent colour; line/area variants get an area fill plus an emphasized
// endpoint dot (mockup sparkline treatment). Colour via token(), never hex.
const CHART_BAR = token('color.chart.blue.bold');

export function TrendSparkline({
  data = [],
  variant = 'line',
  intent = 'link',
  width = 120,
  height = 32,
  label = 'trend',
}) {
  const color = intentColor(intent);

  const first = data[0];
  const last = data[data.length - 1];
  const direction = data.length >= 2 ? (last >= first ? 'up' : 'down') : 'flat';
  const ariaLabel = `${label}: ${data.length} points, ${direction}`;

  const renderContent = () => {
    if (data.length < 2) return null;

    const minY = Math.min(...data);
    const maxY = Math.max(...data);
    const rangeY = maxY - minY || 1;

    if (variant === 'bar') {
      const gap = 1;
      const barW = Math.max(1, (width - gap * (data.length - 1)) / data.length);
      const lastIndex = data.length - 1;
      const bars = data.map((v, i) => {
        const h = Math.max(1, ((v - minY) / rangeY) * height);
        const x = i * (barW + gap);
        return (
          <rect
            key={i}
            x={x}
            y={height - h}
            width={barW}
            height={h}
            rx={Math.min(1.5, barW / 2)}
            fill={i === lastIndex ? color : CHART_BAR}
          />
        );
      });
      // Faint dashed gridlines — only at full chart scale, invisible when mini
      const gridlines = height >= 60
        ? [0.33, 0.66].map((f, i) => (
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
          ))
        : null;
      return (
        <>
          {gridlines}
          {bars}
        </>
      );
    }

    // line / area — shared geometry
    const xOf = (i) => (i / (data.length - 1)) * width;
    const yOf = (v) => height - ((v - minY) / rangeY) * height;
    const pts = data.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ');
    const areaPts = `${pts} ${xOf(data.length - 1)},${height} ${xOf(0)},${height}`;
    const lastX = xOf(data.length - 1);
    const lastY = yOf(data[data.length - 1]);
    const fillOpacity = variant === 'area' ? 0.24 : 0.12;

    return (
      <>
        {/* Area fill under the trend */}
        <polygon points={areaPts} fill={color} opacity={fillOpacity} />
        {/* Trend line */}
        <polyline
          points={pts}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Emphasized endpoint */}
        <circle cx={lastX} cy={lastY} r="2.5" fill={color} />
      </>
    );
  };

  return (
    <div role="img" aria-label={ariaLabel}>
      <svg width={width} height={height} aria-hidden="true">
        {renderContent()}
      </svg>
    </div>
  );
}
