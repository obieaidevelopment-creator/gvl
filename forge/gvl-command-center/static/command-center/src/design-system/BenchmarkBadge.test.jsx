import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BenchmarkBadge } from './BenchmarkBadge';
import { intentColor } from './tokens';

describe('BenchmarkBadge', () => {
  it('renders capitalised tier text for elite', () => {
    render(<BenchmarkBadge tier="elite" />);
    expect(screen.getByText('Elite')).toBeInTheDocument();
  });

  it('renders capitalised tier text for high', () => {
    render(<BenchmarkBadge tier="high" />);
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('renders capitalised tier text for medium', () => {
    render(<BenchmarkBadge tier="medium" />);
    expect(screen.getByText('Medium')).toBeInTheDocument();
  });

  it('renders capitalised tier text for low', () => {
    render(<BenchmarkBadge tier="low" />);
    expect(screen.getByText('Low')).toBeInTheDocument();
  });

  it('explicit label overrides the tier text', () => {
    render(<BenchmarkBadge tier="elite" label="Best in class" />);
    expect(screen.getByText('Best in class')).toBeInTheDocument();
    expect(screen.queryByText('Elite')).toBeNull();
  });

  it('elite maps to success intent colour', () => {
    render(<BenchmarkBadge tier="elite" />);
    const el = screen.getByText('Elite');
    expect(el.style.color).toBe(intentColor('success'));
  });

  it('high maps to link intent colour', () => {
    render(<BenchmarkBadge tier="high" />);
    const el = screen.getByText('High');
    expect(el.style.color).toBe(intentColor('link'));
  });

  it('medium maps to warning intent colour', () => {
    render(<BenchmarkBadge tier="medium" />);
    const el = screen.getByText('Medium');
    expect(el.style.color).toBe(intentColor('warning'));
  });

  it('low maps to danger intent colour', () => {
    render(<BenchmarkBadge tier="low" />);
    const el = screen.getByText('Low');
    expect(el.style.color).toBe(intentColor('danger'));
  });
});
