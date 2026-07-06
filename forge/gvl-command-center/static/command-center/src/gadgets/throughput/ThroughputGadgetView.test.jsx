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

import { ThroughputGadgetView } from './ThroughputGadgetView';

const COMPOSITE = {
  ok: true,
  byYear: [{ year: '2024', created: 10, resolved: 8 }, { year: '2025', created: 6, resolved: 9 }],
  spByModule: [{ module: 'CVI', sp: 20, done: 12 }, { module: 'PTF', sp: 8, done: 8 }],
};

beforeEach(() => {
  mockUseResolver.mockReset();
  mockUseGlobalFilter.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('ThroughputGadgetView', () => {
  it('shows loading while in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<ThroughputGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the resolver errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'down' });
    render(<ThroughputGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('down');
  });

  it('renders a created-vs-resolved bar chart with two series', () => {
    render(<ThroughputGadgetView config={{}} />);
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument();
    expect(screen.getAllByTestId('bar')).toHaveLength(2); // created + resolved
  });

  it('renders the per-module story-point breakdown', () => {
    render(<ThroughputGadgetView config={{}} />);
    expect(screen.getByText('CVI')).toBeInTheDocument();
    expect(screen.getByText('PTF')).toBeInTheDocument();
    expect(screen.getByText('12 / 20 pts done')).toBeInTheDocument();
  });

  // T-028: no active filter → resolver called without a payload (undefined), org-wide result (d)
  it('invokes the getThroughputGadget composite resolver without payload when no filter is active', () => {
    render(<ThroughputGadgetView config={{}} />);
    expect(mockUseResolver).toHaveBeenCalledWith('getThroughputGadget', undefined);
  });

  // T-028: seam — active filter is forwarded to the composite resolver (a)
  it('seam: the global module/date filter is forwarded into the getThroughputGadget composite call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<ThroughputGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith(
        'getThroughputGadget',
        { filters: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } } },
      )
    );
  });
});
