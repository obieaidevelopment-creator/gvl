import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RatioTile } from './RatioTile';

describe('RatioTile', () => {
  it('has role img with aria-label', () => {
    render(<RatioTile value={30} total={50} label="coverage" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'coverage: 30 of 50',
    );
  });

  it('inner svg is aria-hidden', () => {
    const { container } = render(
      <RatioTile value={30} total={50} label="x" />,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders the correct percentage text (60%)', () => {
    render(<RatioTile value={30} total={50} label="coverage" />);
    expect(screen.getByText('60%')).toBeInTheDocument();
  });

  it('renders both value and total numbers', () => {
    render(
      <RatioTile
        value={30}
        total={50}
        label="coverage"
        sublabels={{ value: 'covered', total: 'items' }}
      />,
    );
    expect(screen.getByText('30')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('total=0 shows 0% not NaN', () => {
    render(<RatioTile value={0} total={0} label="empty" />);
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.queryByText('NaN%')).toBeNull();
  });

  it('renders a donut <circle> arc using strokeDasharray', () => {
    const { container } = render(
      <RatioTile value={25} total={100} label="x" />,
    );
    // Should have at least two circles (track + value)
    const circles = container.querySelectorAll('circle');
    expect(circles.length).toBeGreaterThanOrEqual(2);
  });

  it('total=NaN renders "—" not "NaN" for the total, and aria-label uses — for non-finite', () => {
    render(<RatioTile value={5} total={NaN} label="x" sublabels={{ value: 'done', total: 'cap' }} />);
    // formatValue(NaN) → "—"; raw NaN would stringify as "NaN"
    expect(screen.queryByText('NaN')).toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    // aria-label must not contain raw NaN — non-finite total renders as "—"
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'x: 5 of —');
  });

  it('value > total clamps to 100%', () => {
    render(<RatioTile value={150} total={100} label="over" />);
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('sublabels text appears when provided', () => {
    render(
      <RatioTile
        value={30}
        total={50}
        label="coverage"
        sublabels={{ value: 'passed', total: 'total' }}
      />,
    );
    expect(screen.getByText('passed')).toBeInTheDocument();
    expect(screen.getByText('total')).toBeInTheDocument();
  });

  it('null value AND null total → no-data "—" in center, not "0%"', () => {
    render(<RatioTile value={null} total={null} label="ratio" />);
    // Pre-fix this is "0%" — confirming RED is required before the fix
    expect(screen.queryByText('0%')).toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('null total only → no-data "—" in center, not "0%"', () => {
    render(<RatioTile value={5} total={null} label="ratio" />);
    expect(screen.queryByText('0%')).toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });
});
