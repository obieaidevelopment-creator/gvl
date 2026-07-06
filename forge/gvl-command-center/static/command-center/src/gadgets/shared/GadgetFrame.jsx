import React from 'react';
import { Skeleton, EmptyState, ErrorState } from '../../design-system';

// Renders loading / error / empty via the design-system state components, else children.
export function GadgetFrame({ loading, error, empty, emptyMessage = 'No data', onRetry, children }) {
  if (loading) return <Skeleton height={64} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (empty) return <EmptyState message={emptyMessage} />;
  return <>{children}</>;
}
