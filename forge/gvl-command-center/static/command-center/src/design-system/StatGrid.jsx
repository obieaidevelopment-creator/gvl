import React from 'react';
import { token } from '@atlaskit/tokens';
import { EmptyState } from './states';

const GRID_GAP = 12;

// N-up grid of compact stat chips — mockup .stat3/.stat: a neutral-fill chip with a
// tabular value and a subtle label (distinct from the larger bordered KpiStat cards).
export function StatGrid({ items, columns = 3 }) {
  if (!items || items.length === 0) {
    return <EmptyState message="No data available" />;
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gap: GRID_GAP,
      }}
    >
      {items.map((item, i) => (
        <div
          key={i}
          style={{
            background: token('color.background.neutral'),
            borderRadius: 6,
            padding: '10px 12px',
          }}
        >
          <div
            style={{
              fontSize: 20,
              fontWeight: 600,
              color: token('color.text'),
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: '-0.01em',
            }}
          >
            {item.value}
          </div>
          <div style={{ fontSize: 11, fontWeight: 500, color: token('color.text.subtlest'), marginTop: 2 }}>
            {item.label}
          </div>
          {item.sub && (
            <div style={{ fontSize: 11, color: token('color.text.subtlest'), marginTop: 1 }}>{item.sub}</div>
          )}
        </div>
      ))}
    </div>
  );
}
