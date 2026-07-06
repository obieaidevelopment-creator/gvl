import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrendSparkline } from './TrendSparkline';

describe('TrendSparkline', () => {
  it('has role img with aria-label reflecting direction (up)', () => {
    render(<TrendSparkline data={[1, 2, 3, 5, 8]} label="burndown" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'burndown: 5 points, up',
    );
  });

  it('aria-label direction is down when data trends down', () => {
    render(<TrendSparkline data={[8, 5, 3, 2, 1]} label="velocity" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'velocity: 5 points, down',
    );
  });

  it('line variant renders a <polyline> with the right number of points', () => {
    const { container } = render(
      <TrendSparkline data={[1, 2, 3, 4]} variant="line" label="x" />,
    );
    const poly = container.querySelector('polyline');
    expect(poly).not.toBeNull();
    // points attribute has 4 coordinate pairs
    const pairs = poly.getAttribute('points').trim().split(/\s+/);
    expect(pairs.length).toBe(4);
  });

  it('bar variant renders N <rect>s equal to data length', () => {
    const { container } = render(
      <TrendSparkline data={[1, 2, 3, 4, 5]} variant="bar" label="x" />,
    );
    expect(container.querySelectorAll('rect').length).toBe(5);
  });

  it('area variant renders a <polygon>', () => {
    const { container } = render(
      <TrendSparkline data={[2, 4, 3, 6]} variant="area" label="x" />,
    );
    expect(container.querySelector('polygon')).not.toBeNull();
  });

  it('line variant also renders an area-fill <polygon> and an emphasized endpoint <circle>', () => {
    const { container } = render(
      <TrendSparkline data={[1, 2, 3, 4]} variant="line" label="x" />,
    );
    // line stays a polyline (asserted above) but now sits over an area fill…
    expect(container.querySelector('polygon')).not.toBeNull();
    // …with a single emphasized endpoint dot.
    const circles = container.querySelectorAll('circle');
    expect(circles.length).toBe(1);
  });

  it('empty data does not throw and keeps labelled wrapper', () => {
    render(<TrendSparkline data={[]} label="test" />);
    const el = screen.getByRole('img');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-label', 'test: 0 points, flat');
  });

  it('single-point data keeps labelled wrapper without crashing', () => {
    render(<TrendSparkline data={[42]} label="solo" />);
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('svg is aria-hidden', () => {
    const { container } = render(
      <TrendSparkline data={[1, 2, 3]} label="x" />,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
