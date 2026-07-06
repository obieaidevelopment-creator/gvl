import React from 'react';
import { token } from '@atlaskit/tokens';
import { EmptyState } from './states';
import { DrilldownLink } from './DrilldownLink';

// List of rows — mockup .list: a primary line (a drill link when onDrill is given,
// else plain text) with an optional secondary meta line beneath, and a right-aligned
// badge/lozenge slot. Rows are divided by a hairline; the last row has no divider.
export function DataList({ items, emptyMessage = 'No items' }) {
  if (!items || items.length === 0) return <EmptyState message={emptyMessage} />;
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((it, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <li
            key={it.key}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 0',
              borderBottom: isLast ? 'none' : `1px solid ${token('color.border')}`,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: it.onDrill ? 600 : 400,
                  color: it.onDrill ? undefined : token('color.text'),
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {it.onDrill ? <DrilldownLink onClick={it.onDrill}>{it.primary}</DrilldownLink> : it.primary}
              </div>
              {it.secondary && (
                <div
                  style={{
                    fontSize: 11,
                    color: token('color.text.subtlest'),
                    marginTop: 1,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {it.secondary}
                </div>
              )}
            </div>
            {it.badge}
          </li>
        );
      })}
    </ul>
  );
}
