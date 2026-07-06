import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Skeleton, EmptyState, ErrorState } from './states';

describe('state primitives', () => {
  it('Skeleton exposes a loading status role', () => {
    render(<Skeleton />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Loading');
  });

  it('EmptyState shows its message', () => {
    render(<EmptyState message="No issues match" />);
    expect(screen.getByText('No issues match')).toBeInTheDocument();
  });

  it('ErrorState shows the message and fires onRetry', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Boom" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Boom')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
