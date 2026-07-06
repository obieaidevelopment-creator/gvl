import React from 'react';
import './ds.css';
import { token } from '@atlaskit/tokens';
import { surface, intentColor } from './tokens';

export function Skeleton({ height = 16 }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      style={{
        height,
        borderRadius: 6,
        background: token('color.background.neutral'),
        animation: 'cc-pulse 1.2s ease-in-out infinite',
      }}
    />
  );
}

export function EmptyState({ message }) {
  return (
    <div
      role="status"
      style={{ color: surface.subtext, fontSize: 13, padding: '16px 0', textAlign: 'center' }}
    >
      {message}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div
      role="alert"
      style={{ color: intentColor('danger'), fontSize: 13, padding: '16px 0', textAlign: 'center' }}
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          style={{
            marginLeft: 10,
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 500,
            color: surface.subtext,
            background: 'transparent',
            border: 0,
            borderRadius: 3,
            padding: '4px 10px',
          }}
        >
          Retry
        </button>
      )}
    </div>
  );
}
