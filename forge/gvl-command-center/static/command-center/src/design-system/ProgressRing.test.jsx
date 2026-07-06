import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProgressRing } from './ProgressRing';

describe('ProgressRing', () => {
  it('exposes pct + label via an accessible image role', () => {
    render(<ProgressRing pct={92} label="coverage" intent="success" />);
    expect(screen.getByRole('img', { name: 'coverage: 92%' })).toBeInTheDocument();
    expect(screen.getByText('92%')).toBeInTheDocument();
  });

  it('clamps out-of-range pct', () => {
    render(<ProgressRing pct={140} label="x" />);
    expect(screen.getByRole('img', { name: 'x: 100%' })).toBeInTheDocument();
  });

  it('renders 0% when pct is non-finite (undefined)', () => {
    render(<ProgressRing pct={undefined} label="x" />);
    expect(screen.getByRole('img', { name: 'x: 0%' })).toBeInTheDocument();
  });
});
