import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), router: { open: vi.fn() } }));

// Mock recharts so tests don't depend on ResizeObserver/SVG layout. Each chart exposes its
// data length + line connectNulls so null-honoring can be asserted structurally.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  BarChart:  ({ children, data }) => <div data-testid="bar-chart" data-len={data ? data.length : 0}>{children}</div>,
  LineChart: ({ children, data }) => <div data-testid="line-chart" data-len={data ? data.length : 0}>{children}</div>,
  PieChart:  ({ children }) => <div data-testid="pie-chart">{children}</div>,
  Pie:       ({ data, children }) => <div data-testid="pie" data-len={data ? data.length : 0}>{children}</div>,
  Cell:      () => <div data-testid="cell" />,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Legend: () => null,
  Bar:  ({ stackId, dataKey }) => <div data-testid="bar" data-stackid={stackId ? String(stackId) : ''} data-key={String(dataKey)} />,
  Line: ({ connectNulls }) => <div data-testid="line" data-connectnulls={String(connectNulls)} />,
}));

import { ReportView } from './ReportView';

beforeEach(() => { invoke.mockReset(); });

const SCALAR_RD = {
  name: 'Open issues', source: { type: 'jql', jql: 'project = CVI' },
  measure: { agg: 'count' }, dimensions: [], viz: { type: 'kpi' },
};
const scalarEnvelope = (value, band, extra = {}) => ({
  ok: true, shape: 'scalar', data: { value, band },
  meta: { count: value ?? 0, truncated: false, ...extra }, viz: { type: 'kpi' },
});

const SERIES_RD = {
  name: 'Count by type', source: { type: 'jql', jql: 'project = CVI' },
  measure: { agg: 'count' }, dimensions: [{ field: 'issuetype', kind: 'field' }], viz: { type: 'bar' },
};
const seriesEnvelope = (points, extra = {}) => ({
  ok: true, shape: 'series', data: points,
  meta: { count: 8, truncated: false, ...extra }, viz: { type: 'bar' },
});
const POINTS_WITH_NULL = [
  { label: 'Bug', value: 5, band: null },
  { label: 'Task', value: null, band: null }, // all-null measure group → null, NOT 0
  { label: 'Story', value: 3, band: null },
];

describe('ReportView', () => {
  it('shows a configure prompt when source/measure are absent', () => {
    render(<ReportView config={{}} />);
    expect(screen.getByText(/configure this report/i)).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('shows a loading state while runReport is in flight', () => {
    invoke.mockReturnValue(new Promise(() => {}));
    render(<ReportView config={SCALAR_RD} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('scalar shape renders the value as a KPI', async () => {
    invoke.mockResolvedValue(scalarEnvelope(42, 'good'));
    render(<ReportView config={SCALAR_RD} />);
    await waitFor(() => expect(screen.getByText('42')).toBeInTheDocument());
    expect(screen.getByText('Open issues')).toBeInTheDocument();
  });

  it('scalar kpi with display:ring renders a ProgressRing as percent-of-target', async () => {
    // Contract corrected (T-042 P1 ring-honesty): a ring is % of its target, not the raw
    // scalar. value 87 of target 100 → 87%. (Was: raw 87 shown as "87%" with no target — the
    // same clamp path that misread a count of 128 as "100%". A ring now always carries a target.)
    invoke.mockResolvedValue(scalarEnvelope(87, 'amber'));
    render(<ReportView config={{ ...SCALAR_RD, viz: { type: 'kpi', options: { display: 'ring' } }, target: 100 }} />);
    await waitFor(() => expect(screen.getByText('87%')).toBeInTheDocument());
  });

  it('scalar ring shows percent-of-target (value/target), never the raw value clamped to 100%', async () => {
    invoke.mockResolvedValue(scalarEnvelope(128, null));
    render(<ReportView config={{ ...SCALAR_RD, viz: { type: 'kpi', options: { display: 'ring' } }, target: 200 }} />);
    await waitFor(() => expect(screen.getByText('64%')).toBeInTheDocument()); // 128/200
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
  });

  it('scalar ring with NO target falls back to an honest stat (no meaningless full ring)', async () => {
    invoke.mockResolvedValue(scalarEnvelope(128, null));
    render(<ReportView config={{ ...SCALAR_RD, viz: { type: 'kpi', options: { display: 'ring' } } }} />);
    await waitFor(() => expect(screen.getByText('128')).toBeInTheDocument());
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
    expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
  });

  it('scalar null value renders honest "No data" — never a fabricated 0', async () => {
    invoke.mockResolvedValue(scalarEnvelope(null, null, { error: 'scope', count: 0 }));
    render(<ReportView config={SCALAR_RD} />);
    await waitFor(() => expect(screen.getByText(/no data/i)).toBeInTheDocument());
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('series shape renders a bar chart by default', async () => {
    invoke.mockResolvedValue(seriesEnvelope(POINTS_WITH_NULL));
    render(<ReportView config={SERIES_RD} />);
    await waitFor(() => expect(screen.getByTestId('bar-chart')).toBeInTheDocument());
  });

  it('series viz=line renders a line chart with connectNulls=false (null → gap)', async () => {
    invoke.mockResolvedValue(seriesEnvelope(POINTS_WITH_NULL));
    render(<ReportView config={{ ...SERIES_RD, viz: { type: 'line' } }} />);
    await waitFor(() => expect(screen.getByTestId('line-chart')).toBeInTheDocument());
    expect(screen.getByTestId('line').getAttribute('data-connectnulls')).toBe('false');
    // Null point is KEPT in the series (gap), not coerced to 0.
    expect(screen.getByTestId('line-chart').getAttribute('data-len')).toBe('3');
  });

  it('series viz=pie drops null-valued slices (pie has no gap semantics)', async () => {
    invoke.mockResolvedValue(seriesEnvelope(POINTS_WITH_NULL));
    render(<ReportView config={{ ...SERIES_RD, viz: { type: 'pie' } }} />);
    await waitFor(() => expect(screen.getByTestId('pie-chart')).toBeInTheDocument());
    // 3 points, 1 null → 2 slices.
    expect(screen.getByTestId('pie').getAttribute('data-len')).toBe('2');
  });

  it('empty series renders honest "No data"', async () => {
    invoke.mockResolvedValue(seriesEnvelope([]));
    render(<ReportView config={SERIES_RD} />);
    await waitFor(() => expect(screen.getByText(/no data/i)).toBeInTheDocument());
  });

  it('time-series envelope (W1..Wn buckets, a null gap) renders line-over-TIME with connectNulls=false', async () => {
    // The T-042 P1b date-bucket shape: {label:'W1',value:N} points, one bucket legitimately
    // null (e.g. resolutiondate with no bugs resolved that week). ReportView needs NO change —
    // it renders the same LineChart; the null bucket stays a gap, never a fabricated 0.
    const timePoints = [
      { label: 'W1', value: 4, band: null },
      { label: 'W2', value: 0, band: null }, // a REAL 0 bucket — kept, not a gap
      { label: 'W3', value: null, band: null }, // absent/failed bucket — a gap
      { label: 'W4', value: 2, band: null },
    ];
    const TIME_RD = { ...SERIES_RD, name: 'Defects Created (10 wk)',
      dimensions: [{ field: 'created', kind: 'date', bucket: 'week', windows: 10 }], viz: { type: 'line' } };
    invoke.mockResolvedValue(seriesEnvelope(timePoints));
    render(<ReportView config={TIME_RD} />);
    await waitFor(() => expect(screen.getByTestId('line-chart')).toBeInTheDocument());
    expect(screen.getByTestId('line').getAttribute('data-connectnulls')).toBe('false');
    expect(screen.getByTestId('line-chart').getAttribute('data-len')).toBe('4'); // null bucket KEPT as a gap
  });

  it('meta.truncated surfaces a partial-results banner', async () => {
    invoke.mockResolvedValue(seriesEnvelope(POINTS_WITH_NULL, { truncated: true, count: 5000 }));
    render(<ReportView config={SERIES_RD} />);
    await waitFor(() => expect(screen.getByText(/partial results/i)).toBeInTheDocument());
  });

  it('toggling viz re-renders without a re-invoke (render toggle, not re-query)', async () => {
    invoke.mockResolvedValue(seriesEnvelope(POINTS_WITH_NULL));
    const { rerender } = render(<ReportView config={{ ...SERIES_RD, viz: { type: 'bar' } }} />);
    await waitFor(() => expect(screen.getByTestId('bar-chart')).toBeInTheDocument());
    expect(invoke).toHaveBeenCalledTimes(1);
    rerender(<ReportView config={{ ...SERIES_RD, viz: { type: 'line' } }} />);
    await waitFor(() => expect(screen.getByTestId('line-chart')).toBeInTheDocument());
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

// T-042 P1c — the MATRIX shape (field×field): a pivot table (default) or a stacked bar, toggled
// by viz.type ('pivot' | 'stacked-bar'). Dense grid — a null cell is a BLANK in the pivot (never a
// fabricated 0/dash), and the stacked bar draws one series per column.
describe('ReportView — 2-dim matrix (pivot + stacked bar)', () => {
  const MATRIX_RD = {
    name: 'Count by type × priority', source: { type: 'jql', jql: 'project = CVI' },
    measure: { agg: 'count' },
    dimensions: [{ field: 'issuetype', kind: 'field' }, { field: 'priority', kind: 'field' }],
    viz: { type: 'pivot' },
  };
  const matrixEnvelope = (viz = { type: 'pivot' }, extra = {}) => ({
    ok: true, shape: 'matrix',
    rowOrder: ['Bug', 'Story'], colOrder: ['High', 'Low'],
    data: [
      { row: 'Bug', col: 'High', value: 5 }, { row: 'Bug', col: 'Low', value: 2 },
      { row: 'Story', col: 'High', value: 1 }, { row: 'Story', col: 'Low', value: null },
    ],
    meta: { count: 8, truncated: false, ...extra }, viz,
  });

  it('matrix + viz=pivot renders a pivot table: row/col headers + cell values, BLANK for a null cell', async () => {
    invoke.mockResolvedValue(matrixEnvelope({ type: 'pivot' }));
    render(<ReportView config={MATRIX_RD} />);
    await waitFor(() => expect(screen.getByTestId('pivot-table')).toBeInTheDocument());
    // Column headers + row headers present.
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Low')).toBeInTheDocument();
    expect(screen.getByText('Bug')).toBeInTheDocument();
    expect(screen.getByText('Story')).toBeInTheDocument();
    // Cell values present; the null (Story×Low) is a BLANK — never a fabricated 0 or a "—".
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('matrix + viz=stacked-bar renders ONE series per COLUMN (X = rows) — asymmetric grid discriminates per-column vs per-row', async () => {
    // 2 rows × 3 cols: one <Bar> per column ⇒ 3 bars (a per-ROW regression would draw 2), each keyed to
    // its column label in colOrder, and the X axis has one datum per row (2) — so a swapped row/col
    // mapping fails on BOTH counts (2 bars, or data-len 3).
    invoke.mockResolvedValue({
      ok: true, shape: 'matrix',
      rowOrder: ['Bug', 'Story'], colOrder: ['High', 'Med', 'Low'],
      data: [
        { row: 'Bug', col: 'High', value: 5 }, { row: 'Bug', col: 'Med', value: 3 }, { row: 'Bug', col: 'Low', value: 2 },
        { row: 'Story', col: 'High', value: 1 }, { row: 'Story', col: 'Med', value: 4 }, { row: 'Story', col: 'Low', value: null },
      ],
      meta: { count: 15, truncated: false }, viz: { type: 'stacked-bar' },
    });
    render(<ReportView config={{ ...MATRIX_RD, viz: { type: 'stacked-bar' } }} />);
    await waitFor(() => expect(screen.getByTestId('bar-chart')).toBeInTheDocument());
    // X axis = rows: one datum per rowOrder entry.
    expect(screen.getByTestId('bar-chart').getAttribute('data-len')).toBe('2');
    // One <Bar> per COLUMN (3), each keyed to its column label in colOrder, all sharing a stackId.
    const bars = screen.getAllByTestId('bar');
    expect(bars).toHaveLength(3);
    expect(bars.map((b) => b.getAttribute('data-key'))).toEqual(['High', 'Med', 'Low']);
    expect(bars.every((b) => b.getAttribute('data-stackid') && b.getAttribute('data-stackid') !== '')).toBe(true);
  });

  it('matrix truncated surfaces the partial-results banner', async () => {
    invoke.mockResolvedValue(matrixEnvelope({ type: 'pivot' }, { truncated: true, count: 1000 }));
    render(<ReportView config={MATRIX_RD} />);
    await waitFor(() => expect(screen.getByText(/partial results/i)).toBeInTheDocument());
  });

  it('an empty matrix (no rows/cols) renders honest "No data"', async () => {
    invoke.mockResolvedValue({
      ok: true, shape: 'matrix', rowOrder: [], colOrder: [], data: [],
      meta: { count: 0, truncated: false, error: 'no_data' }, viz: { type: 'pivot' },
    });
    render(<ReportView config={MATRIX_RD} />);
    await waitFor(() => expect(screen.getByText(/no data/i)).toBeInTheDocument());
  });
});
