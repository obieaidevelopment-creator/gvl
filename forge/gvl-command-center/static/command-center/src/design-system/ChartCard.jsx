import React from 'react';
import { token } from '@atlaskit/tokens';
import { Skeleton, EmptyState, ErrorState } from './states';

// The card/panel shell for a gadget or console panel — native ADS surface with a
// header (title + optional caption + optional actions slot) over a body that
// resolves loading / error / empty / content states.
export function ChartCard({
  title, caption, state = 'ready', error, onRetry,
  isEmpty = false, emptyMessage = 'No data', actions, children,
}) {
  let body;
  if (error) body = <ErrorState message={error} onRetry={onRetry} />;
  else if (state === 'loading') body = <Skeleton height={200} />;
  else if (isEmpty) body = <EmptyState message={emptyMessage} />;
  else body = children;

  return (
    <div
      style={{
        background: token('elevation.surface'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        boxShadow: token('elevation.shadow.raised'),
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          padding: '14px 16px 10px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: token('color.text'), lineHeight: 1.3 }}>
            {title}
          </h3>
          {caption && (
            <div style={{ color: token('color.text.subtlest'), fontSize: 12, marginTop: 2 }}>{caption}</div>
          )}
        </div>
        {actions}
      </div>
      <div style={{ padding: '0 16px 16px' }}>{body}</div>
    </div>
  );
}
