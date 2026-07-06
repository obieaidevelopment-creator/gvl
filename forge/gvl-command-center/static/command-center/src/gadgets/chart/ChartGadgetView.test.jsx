import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), router: { open: vi.fn() } }));

// Mock recharts so tests don't depend on ResizeObserver/SVG layout.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  ComposedChart: ({ children }) => <div data-testid="composed-chart">{children}</div>,
  BarChart:      ({ children }) => <div data-testid="bar-chart">{children}</div>,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null,
  Tooltip: () => null,
  Line:  () => <div data-testid="line" />,
  Area:  () => <div data-testid="area" />,
  Bar:   () => <div data-testid="bar" />,
  ReferenceLine: ({ label }) => (
    <div data-testid="reference-line">{label && label.value}</div>
  ),
}));

// Dynamic mock so individual tests can override the returned module value.
const mockGlobalFilter = vi.fn();
vi.mock('../shared/useGlobalFilter', () => ({
  useGlobalFilter: () => mockGlobalFilter(),
}));

import { ChartGadgetView } from './ChartGadgetView';

beforeEach(() => {
  invoke.mockReset();
  mockGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
});

function mockBoth({ metric, snapshots }) {
  invoke.mockImplementation((fn) => {
    if (fn === 'getMetric')    return Promise.resolve(metric);
    if (fn === 'getSnapshots') return Promise.resolve(snapshots);
    return Promise.reject(new Error('unknown resolver: ' + fn));
  });
}

const SCALAR = {
  ok: true, id: 'on-time-pct', name: 'On-time delivery %',
  description: 'Share of on-time projects.',
  unit: 'percent', band: 'good', value: 85, target: 95,
  thresholds: { good: 90, amber: 70 }, direction: 'higher', valueShape: 'scalar',
  drilldownJql: null,
};

const SERIES = {
  ok: true, id: 'aging-wip', name: 'Aging WIP',
  description: 'In-progress ages.', unit: 'count', band: null,
  valueShape: 'series', target: null, thresholds: null,
  value: [
    { bucket: '<7d', count: 5 }, { bucket: '7–14d', count: 3 },
    { bucket: '14–30d', count: 1 }, { bucket: '30d+', count: 0 },
  ],
};

function daysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10);
}

const SNAP_POINTS = [
  { date: daysAgo(10), value: 80 },
  { date: daysAgo(5),  value: 85 },
];

describe('ChartGadgetView', () => {
  it('shows empty state when no metricId configured', () => {
    render(<ChartGadgetView config={{}} />);
    expect(screen.getByText(/pick a metric/i)).toBeInTheDocument();
  });

  it('shows loading skeleton while getMetric is in-flight', () => {
    invoke.mockReturnValue(new Promise(() => {}));
    render(<ChartGadgetView config={{ metricId: 'on-time-pct' }} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows error when getMetric returns {ok:false}', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({ ok: false, error: 'unknown metric: z' });
      return Promise.resolve({ ok: true, points: [], count: 0 });
    });
    render(<ChartGadgetView config={{ metricId: 'z' }} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('unknown metric: z'));
  });

  it('scalar metric with ≥2 snapshot points renders trend (ComposedChart)', async () => {
    mockBoth({ metric: SCALAR, snapshots: { ok: true, points: SNAP_POINTS, count: 2 } });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() => expect(screen.getByTestId('composed-chart')).toBeInTheDocument());
    expect(screen.getByText('On-time delivery %')).toBeInTheDocument();
  });

  it('shows "No snapshot history yet" when fewer than 2 points after filter', async () => {
    mockBoth({ metric: SCALAR, snapshots: { ok: true, points: [], count: 0 } });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(screen.getByText(/no snapshot history yet/i)).toBeInTheDocument()
    );
  });

  it('series metric renders distribution (BarChart)', async () => {
    invoke.mockResolvedValue(SERIES);
    render(<ChartGadgetView config={{ metricId: 'aging-wip' }} />);
    await waitFor(() => expect(screen.getByTestId('bar-chart')).toBeInTheDocument());
  });

  it('showTarget=true and metric has target renders a ReferenceLine with label "Target"', async () => {
    mockBoth({ metric: SCALAR, snapshots: { ok: true, points: SNAP_POINTS, count: 2 } });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct', showTarget: true }} />);
    await waitFor(() => expect(screen.getByTestId('composed-chart')).toBeInTheDocument());
    expect(screen.getByText('Target')).toBeInTheDocument();
  });

  it('showTarget=false suppresses the target ReferenceLine', async () => {
    mockBoth({ metric: SCALAR, snapshots: { ok: true, points: SNAP_POINTS, count: 2 } });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct', showTarget: false }} />);
    await waitFor(() => expect(screen.getByTestId('composed-chart')).toBeInTheDocument());
    expect(screen.queryByText('Target')).not.toBeInTheDocument();
  });

  it('gadget seam: non-null global filter module reaches getMetric filters payload', async () => {
    // Regression guard for the prior no-op bounce: the forwarding glue
    // `(filter && filter.module) ? { module: filter.module } : undefined` must pass
    // {module} through to useMetric/invoke when filter.module is truthy.
    mockGlobalFilter.mockReturnValue({ loading: false, filter: { module: 'CVI', dateRange: null }, error: null });
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric')    return Promise.resolve(SCALAR);
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown resolver: ' + fn));
    });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'on-time-pct', filters: { module: 'CVI' } })
    );
  });

  it('gadget seam (T-010): a global date window reaches getMetric, alongside the module', async () => {
    mockGlobalFilter.mockReturnValue({
      loading: false,
      filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      error: null,
    });
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric')    return Promise.resolve(SCALAR);
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown resolver: ' + fn));
    });
    render(<ChartGadgetView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', {
        metricId: 'on-time-pct',
        filters: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      })
    );
  });
});
