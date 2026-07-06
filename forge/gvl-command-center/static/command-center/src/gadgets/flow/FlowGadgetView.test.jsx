import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mockUseMetric = vi.fn();
const mockUseResolver = vi.fn();
const mockUseGlobalFilter = vi.fn();
vi.mock('../shared/useMetric', () => ({ useMetric: (...a) => mockUseMetric(...a) }));
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));
vi.mock('../shared/useGlobalFilter', () => ({ useGlobalFilter: () => mockUseGlobalFilter() }));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  BarChart: ({ children }) => <div data-testid="bar-chart">{children}</div>,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Legend: () => null,
  Bar: () => <div data-testid="bar" />, Cell: () => null,
}));

import { FlowGadgetView } from './FlowGadgetView';

const AGING = {
  ok: true, id: 'aging-wip', valueShape: 'series', unit: 'count',
  value: [{ bucket: '<7d', count: 5 }, { bucket: '7–14d', count: 3 }, { bucket: '14–30d', count: 1 }, { bucket: '30d+', count: 2 }],
};
const COMPOSITE = { ok: true, statusDist: [{ name: 'To Do', value: 4 }, { name: 'In Progress', value: 7 }, { name: 'Done', value: 20 }] };

beforeEach(() => {
  mockUseMetric.mockReset(); mockUseResolver.mockReset(); mockUseGlobalFilter.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseMetric.mockReturnValue({ loading: false, data: AGING, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('FlowGadgetView', () => {
  it('shows loading while the composite is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<FlowGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the aging metric errors', () => {
    mockUseMetric.mockReturnValue({ loading: false, data: null, error: 'metric down' });
    render(<FlowGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('metric down');
  });

  it('renders the status distribution tiles', () => {
    render(<FlowGadgetView config={{}} />);
    expect(screen.getByText('To Do')).toBeInTheDocument();
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('renders the aging-WIP bar chart and flags the stalled (30d+) count', () => {
    render(<FlowGadgetView config={{}} />);
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument();
    expect(screen.getByText(/2 stalled/i)).toBeInTheDocument();
  });

  it('seam: the global module/date filter is forwarded into the aging-wip getMetric call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<FlowGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseMetric).toHaveBeenCalledWith('aging-wip', { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } })
    );
  });

  // T-028: seam — active filter is forwarded to the status-dist composite resolver (a)
  it('seam: the global module/date filter is forwarded into the getFlowGadget composite call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<FlowGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith(
        'getFlowGadget',
        { filters: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } } },
      )
    );
  });

  // T-028: no active filter → composite resolver called without payload (d)
  it('invokes the getFlowGadget composite resolver without payload when no filter is active', () => {
    render(<FlowGadgetView config={{}} />);
    expect(mockUseResolver).toHaveBeenCalledWith('getFlowGadget', undefined);
  });
});
