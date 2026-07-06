import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockUseMetric = vi.fn();
const mockUseResolver = vi.fn();
const mockUseGlobalFilter = vi.fn();
vi.mock('../shared/useMetric', () => ({ useMetric: (...a) => mockUseMetric(...a) }));
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));
vi.mock('../shared/useGlobalFilter', () => ({ useGlobalFilter: () => mockUseGlobalFilter() }));

const mockRouterOpen = vi.fn();
vi.mock('@forge/bridge', () => ({ router: { open: (...a) => mockRouterOpen(...a) } }));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  BarChart: ({ children }) => <div data-testid="bar-chart">{children}</div>,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Legend: () => null,
  Bar: () => <div data-testid="bar" />, Cell: () => null,
}));

import { QualityGadgetView } from './QualityGadgetView';

const KPI = { ok: true, id: 'soc2-coverage', name: 'SOC2 approval coverage', unit: 'percent', value: 92, band: 'amber', target: 100, valueShape: 'scalar' };
const COMPOSITE = {
  ok: true,
  defectByModule: [{ module: 'CVI', bugs: 3, total: 30, pct: 10 }, { module: 'PTF', bugs: 1, total: 20, pct: 5 }],
  approval: { yes: 50, no: 10, humanValidated: 8 },
  soc2Gaps: [{ key: 'UGVL-9', summary: 'Missing implemented-by', module: 'CVI' }],
};

beforeEach(() => {
  mockUseMetric.mockReset(); mockUseResolver.mockReset(); mockUseGlobalFilter.mockReset(); mockRouterOpen.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseMetric.mockReturnValue({ loading: false, data: KPI, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('QualityGadgetView', () => {
  it('shows loading while the composite is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<QualityGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the SOC2 metric errors', () => {
    mockUseMetric.mockReturnValue({ loading: false, data: null, error: 'metric err' });
    render(<QualityGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('metric err');
  });

  it('renders the SOC2 coverage gauge from the registry KPI', () => {
    render(<QualityGadgetView config={{}} />);
    expect(screen.getByText('SOC2 coverage')).toBeInTheDocument();
    expect(screen.getByText('92')).toBeInTheDocument();
  });

  it('renders the defect-by-module chart and approval tiles', () => {
    render(<QualityGadgetView config={{}} />);
    expect(screen.getByTestId('bar-chart')).toBeInTheDocument();
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('Human-validated')).toBeInTheDocument();
  });

  it('renders the SOC2-gap list and drills to the issue', () => {
    render(<QualityGadgetView config={{}} />);
    expect(screen.getByText(/UGVL-9/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/UGVL-9/));
    expect(mockRouterOpen).toHaveBeenCalledWith('/browse/UGVL-9');
  });

  it('seam: the global module/date filter is forwarded into the soc2-coverage getMetric call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<QualityGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseMetric).toHaveBeenCalledWith('soc2-coverage', { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } })
    );
  });

  // T-028: seam — active filter is forwarded to the defect-composite resolver (a)
  it('seam: the global module/date filter is forwarded into the getQualityGadget composite call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<QualityGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith(
        'getQualityGadget',
        { filters: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } } },
      )
    );
  });

  // T-028: no active filter → composite resolver called without payload (d)
  it('invokes the getQualityGadget composite resolver without payload when no filter is active', () => {
    render(<QualityGadgetView config={{}} />);
    expect(mockUseResolver).toHaveBeenCalledWith('getQualityGadget', undefined);
  });
});
