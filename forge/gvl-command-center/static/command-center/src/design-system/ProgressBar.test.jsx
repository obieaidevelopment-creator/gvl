import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProgressBar } from './ProgressBar';
import { intentColor } from './tokens';

describe('ProgressBar', () => {
  it('has progressbar role with correct aria attributes', () => {
    render(<ProgressBar value={75} max={100} label="Sprint progress" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '75');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).toHaveAttribute('aria-label', 'Sprint progress');
  });

  it('fill width is proportional to value/max', () => {
    const { container } = render(<ProgressBar value={50} max={200} label="x" />);
    // 50/200 = 25%
    const fill = container.querySelector('[data-testid="pb-fill"]');
    expect(fill.style.width).toBe('25%');
  });

  it('clamps value greater than max to 100%', () => {
    const { container } = render(<ProgressBar value={150} max={100} label="x" />);
    const fill = container.querySelector('[data-testid="pb-fill"]');
    expect(fill.style.width).toBe('100%');
  });

  it('renders target tick at correct position', () => {
    const { container } = render(<ProgressBar value={50} max={100} target={80} label="x" />);
    // 80/100 = 80%
    const tick = container.querySelector('[data-testid="pb-target"]');
    expect(tick).not.toBeNull();
    expect(tick.style.left).toBe('80%');
  });

  it('applies intentColor to fill', () => {
    const { container } = render(<ProgressBar value={60} max={100} intent="success" label="x" />);
    const fill = container.querySelector('[data-testid="pb-fill"]');
    expect(fill.style.backgroundColor).toBe(intentColor('success'));
  });

  it('mode remaining fills max-value fraction', () => {
    const { container } = render(<ProgressBar value={25} max={100} mode="remaining" label="x" />);
    // remaining = (100-25)/100 = 75%
    const fill = container.querySelector('[data-testid="pb-fill"]');
    expect(fill.style.width).toBe('75%');
  });

  it('shows a text readout', () => {
    render(<ProgressBar value={75} max={100} label="x" />);
    // should show "75%" or "75/100" — just assert something numeric is present
    expect(screen.getByText(/75/)).toBeInTheDocument();
  });
});
