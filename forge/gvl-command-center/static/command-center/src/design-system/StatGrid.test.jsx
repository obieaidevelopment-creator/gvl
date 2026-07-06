import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatGrid } from './StatGrid';

describe('StatGrid', () => {
  it('renders a KpiStat for each item', () => {
    const items = [
      { value: '92%', label: 'Coverage' },
      { value: '7d', label: 'Lead time' },
      { value: '4', label: 'Open bugs' },
    ];
    render(<StatGrid items={items} />);
    expect(screen.getByText('92%')).toBeInTheDocument();
    expect(screen.getByText('7d')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('Coverage')).toBeInTheDocument();
    expect(screen.getByText('Lead time')).toBeInTheDocument();
    expect(screen.getByText('Open bugs')).toBeInTheDocument();
  });

  it('applies the requested column count as a CSS grid style', () => {
    const items = [
      { value: '1', label: 'A' },
      { value: '2', label: 'B' },
    ];
    const { container } = render(<StatGrid items={items} columns={2} />);
    const grid = container.firstChild;
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, 1fr)');
  });

  it('defaults to 3 columns', () => {
    const { container } = render(
      <StatGrid items={[{ value: '1', label: 'A' }]} />
    );
    const grid = container.firstChild;
    expect(grid.style.gridTemplateColumns).toBe('repeat(3, 1fr)');
  });

  it('shows EmptyState when items array is empty', () => {
    render(<StatGrid items={[]} />);
    // EmptyState renders with role="status"
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('EmptyState message mentions no data', () => {
    render(<StatGrid items={[]} />);
    expect(screen.getByText(/no data/i)).toBeInTheDocument();
  });
});
