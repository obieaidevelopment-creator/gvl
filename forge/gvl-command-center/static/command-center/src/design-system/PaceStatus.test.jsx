import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaceStatus } from './PaceStatus';
import { intentColor } from './tokens';

describe('PaceStatus', () => {
  it('renders On Track for on-track status', () => {
    render(<PaceStatus status="on-track" />);
    expect(screen.getByText('On Track')).toBeInTheDocument();
  });

  it('renders Behind for behind status', () => {
    render(<PaceStatus status="behind" />);
    expect(screen.getByText('Behind')).toBeInTheDocument();
  });

  it('renders At Risk for at-risk status', () => {
    render(<PaceStatus status="at-risk" />);
    expect(screen.getByText('At Risk')).toBeInTheDocument();
  });

  it('on-track maps to success intent colour', () => {
    render(<PaceStatus status="on-track" />);
    const el = screen.getByText('On Track');
    expect(el.style.color).toBe(intentColor('success'));
  });

  it('behind maps to warning intent colour', () => {
    render(<PaceStatus status="behind" />);
    const el = screen.getByText('Behind');
    expect(el.style.color).toBe(intentColor('warning'));
  });

  it('at-risk maps to danger intent colour', () => {
    render(<PaceStatus status="at-risk" />);
    const el = screen.getByText('At Risk');
    expect(el.style.color).toBe(intentColor('danger'));
  });

  it('label overrides display text', () => {
    render(<PaceStatus status="on-track" label="Ahead of Schedule" />);
    expect(screen.getByText('Ahead of Schedule')).toBeInTheDocument();
    expect(screen.queryByText('On Track')).toBeNull();
  });

  it('unknown status renders without throwing', () => {
    expect(() => render(<PaceStatus status="foo" />)).not.toThrow();
    expect(screen.getByText('foo')).toBeInTheDocument();
  });
});
