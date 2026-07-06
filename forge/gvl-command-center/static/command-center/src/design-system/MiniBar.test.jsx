import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { token } from '@atlaskit/tokens';
import { MiniBar } from './MiniBar';
import { intentColor } from './tokens';

describe('MiniBar', () => {
  it('has role img with aria-label including trend direction', () => {
    render(<MiniBar data={[1, 2, 3]} label="activity" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'activity: 3 bars, up',
    );
  });

  it('inner svg is aria-hidden', () => {
    const { container } = render(<MiniBar data={[1, 2]} label="x" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders N <rect>s equal to data length', () => {
    const { container } = render(<MiniBar data={[1, 2, 3, 4, 5]} label="x" />);
    expect(container.querySelectorAll('rect').length).toBe(5);
  });

  it('tallest bar maps to full height', () => {
    const { container } = render(
      <MiniBar data={[5, 10, 3]} height={20} label="x" />,
    );
    const rects = container.querySelectorAll('rect');
    const heights = Array.from(rects).map((r) => Number(r.getAttribute('height')));
    expect(Math.max(...heights)).toBe(20);
  });

  it('bars are proportionally scaled to max value', () => {
    // data=[4,8], height=20 → heights=[10,20]
    const { container } = render(
      <MiniBar data={[4, 8]} height={20} label="x" />,
    );
    const rects = container.querySelectorAll('rect');
    const h0 = Number(rects[0].getAttribute('height'));
    const h1 = Number(rects[1].getAttribute('height'));
    expect(h1).toBe(20);
    expect(h0).toBeCloseTo(10, 0);
  });

  it('emphasizes the last bar with intentColor and uses chart-blue for the rest', () => {
    const { container } = render(
      <MiniBar data={[1, 2, 3]} intent="success" label="x" />,
    );
    const rects = container.querySelectorAll('rect');
    const last = rects[rects.length - 1];
    // Current (last) bar carries the intent colour…
    expect(last.getAttribute('fill')).toBe(intentColor('success'));
    // …while the earlier series bars use the chart-blue token, not the intent.
    expect(rects[0].getAttribute('fill')).toBe(token('color.chart.blue.bold'));
    expect(rects[0].getAttribute('fill')).not.toBe(intentColor('success'));
  });

  it('default intent emphasizes the last bar to color.link', () => {
    const { container } = render(<MiniBar data={[1, 2, 3]} label="x" />);
    const rects = container.querySelectorAll('rect');
    expect(rects[rects.length - 1].getAttribute('fill')).toBe(intentColor('link'));
  });

  it('renders a baseline line beneath the bars', () => {
    const { container } = render(<MiniBar data={[1, 2, 3]} label="x" />);
    expect(container.querySelector('line')).not.toBeNull();
  });

  it('empty data does not crash and keeps labelled wrapper', () => {
    render(<MiniBar data={[]} label="empty" />);
    const el = screen.getByRole('img');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-label', 'empty: 0 bars, flat');
  });
});
