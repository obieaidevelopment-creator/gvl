import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mockUseResolver = vi.fn();
const mockUseGlobalFilter = vi.fn();
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));
vi.mock('../shared/useGlobalFilter', () => ({ useGlobalFilter: () => mockUseGlobalFilter() }));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  BarChart: ({ children }) => <div data-testid="bar-chart">{children}</div>,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Legend: () => null,
  Bar: () => <div data-testid="bar" />, Cell: () => null,
}));

import { HoursGadgetView } from './HoursGadgetView';

const COMPOSITE = {
  ok: true, devTotal: 120, qaTotal: 40,
  byPerson: [{ name: 'Alice', dev: 30, qa: 5 }, { name: 'Bob', dev: 10, qa: 20 }],
};

beforeEach(() => {
  mockUseResolver.mockReset();
  mockUseGlobalFilter.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('HoursGadgetView', () => {
  it('shows loading while in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<HoursGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the resolver errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'nope' });
    render(<HoursGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('nope');
  });

  it('renders team-total tiles (Dev / QA / Total)', () => {
    render(<HoursGadgetView config={{}} />);
    expect(screen.getByText('Dev hours')).toBeInTheDocument();
    expect(screen.getByText('QA hours')).toBeInTheDocument();
    expect(screen.getByText('120h')).toBeInTheDocument();
    expect(screen.getByText('160h')).toBeInTheDocument();
  });

  it('renders a per-person grouped bar chart with two series (dev + qa)', () => {
    render(<HoursGadgetView config={{}} />);
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument();
    expect(screen.getAllByTestId('bar')).toHaveLength(2); // dev + qa
  });

  // T-028: no active filter → resolver called without a payload (undefined), org-wide result (d)
  it('invokes the getHoursGadget composite resolver without payload when no filter is active', () => {
    render(<HoursGadgetView config={{}} />);
    expect(mockUseResolver).toHaveBeenCalledWith('getHoursGadget', undefined);
  });

  // T-028: seam — active filter is forwarded to the composite resolver (a)
  it('seam: the global module/date filter is forwarded into the getHoursGadget composite call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'MVL', dateRange: { start: '2025-01-01', end: '2025-12-31' } }, error: null,
    });
    render(<HoursGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith(
        'getHoursGadget',
        { filters: { module: 'MVL', dateRange: { start: '2025-01-01', end: '2025-12-31' } } },
      )
    );
  });
});
