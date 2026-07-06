import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BulletChart } from './BulletChart';

describe('BulletChart', () => {
  it('has role img with aria-label containing value and target', () => {
    render(<BulletChart value={80} target={100} label="sprint velocity" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'sprint velocity: 80, target 100',
    );
  });

  it('inner svg is aria-hidden', () => {
    const { container } = render(
      <BulletChart value={50} target={100} label="x" />,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('value bar width is proportional to value/max', () => {
    // width=200, max=200, value=50 → bar width = (50/200)*200 = 50
    const { container } = render(
      <BulletChart value={50} target={100} max={200} label="x" width={200} />,
    );
    const bar = container.querySelector('[data-testid="bc-value"]');
    expect(bar).not.toBeNull();
    expect(Number(bar.getAttribute('width'))).toBeCloseTo(50, 0);
  });

  it('target tick x is proportional to target/max', () => {
    // width=200, max=100, target=80 → x = (80/100)*200 = 160
    const { container } = render(
      <BulletChart value={50} target={80} max={100} label="x" width={200} />,
    );
    const tick = container.querySelector('[data-testid="bc-target"]');
    expect(tick).not.toBeNull();
    expect(Number(tick.getAttribute('x1'))).toBeCloseTo(160, 0);
  });

  it('renders N zone bands when zones provided', () => {
    const zones = [
      { upTo: 50, intent: 'danger' },
      { upTo: 80, intent: 'warning' },
      { upTo: 100, intent: 'success' },
    ];
    const { container } = render(
      <BulletChart value={70} target={80} max={100} label="x" zones={zones} />,
    );
    const bands = container.querySelectorAll('[data-testid="bc-range"]');
    expect(bands.length).toBe(3);
  });

  it('max defaults to target * 1.5 when not provided', () => {
    // target=100, default max=150; value=75 → width=(75/150)*W
    const { container } = render(
      <BulletChart value={75} target={100} label="x" width={150} />,
    );
    const bar = container.querySelector('[data-testid="bc-value"]');
    // 75/150 * 150 = 75
    expect(Number(bar.getAttribute('width'))).toBeCloseTo(75, 0);
  });

  it('renders value label text', () => {
    render(<BulletChart value={42} target={100} label="x" />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('no target/max: renders without throwing, aria-label has no NaN and uses — for missing target', () => {
    render(<BulletChart value={5} label="x" />);
    const el = screen.getByRole('img');
    expect(el).toBeInTheDocument();
    expect(el.getAttribute('aria-label')).not.toMatch(/NaN/);
    expect(el.getAttribute('aria-label')).toContain('—');
  });
});
