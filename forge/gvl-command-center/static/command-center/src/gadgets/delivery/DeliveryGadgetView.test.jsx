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

import { DeliveryGadgetView } from './DeliveryGadgetView';

const KPI = { ok: true, id: 'on-time-pct', name: 'On-time delivery %', unit: 'percent', value: 80, band: 'amber', target: 95, valueShape: 'scalar' };
const COMPOSITE = {
  ok: true, slipMedian: 5, slipped: 2, onTime: 8, slipN: 10, onTimePct: 80,
  atRisk: [
    { key: 'UGVL-1', summary: 'Late epic', slip: 12, module: 'CVI' },
    { key: 'UGVL-2', summary: 'Slipping project', slip: 4, module: 'MVL' },
  ],
};

beforeEach(() => {
  mockUseMetric.mockReset(); mockUseResolver.mockReset(); mockUseGlobalFilter.mockReset(); mockRouterOpen.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseMetric.mockReturnValue({ loading: false, data: KPI, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('DeliveryGadgetView', () => {
  it('shows loading while the composite is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<DeliveryGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the composite resolver errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'boom' });
    render(<DeliveryGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
  });

  it('renders the on-time KPI (from getMetric) and the slipped/median tiles (from the composite)', () => {
    render(<DeliveryGadgetView config={{}} />);
    // 80% now appears in both the ring centre and the hero value → assert at least one
    expect(screen.getAllByText('80%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Slipped')).toBeInTheDocument();
    expect(screen.getByText('Median slip')).toBeInTheDocument();
  });

  it('leads with a band-coloured on-time ProgressRing (mock On-time gadget hero)', () => {
    render(<DeliveryGadgetView config={{}} />);
    // ProgressRing renders role="img" with the pct in its accessible name
    expect(screen.getByRole('img', { name: /on time: 80%/i })).toBeInTheDocument();
  });

  it('fires the "N pts below target" lozenge when the band is below target (amber/bad)', () => {
    // default KPI: value 80, target 95, band 'amber'
    render(<DeliveryGadgetView config={{}} />);
    expect(screen.getByText(/pts below target/i)).toBeInTheDocument();
    expect(screen.queryByText('On target')).toBeNull();
  });

  it('null on-time value (metric + composite both null) → renders "—", never a fabricated 0% ring', () => {
    mockUseMetric.mockReturnValue({ loading: false, data: { ...KPI, value: null, band: null }, error: null });
    mockUseResolver.mockReturnValue({ loading: false, data: { ...COMPOSITE, onTimePct: null }, error: null });
    render(<DeliveryGadgetView config={{}} />);
    // The ring is guarded on absent data — no 0% ProgressRing; a neutral "—" stands in (mirrors HomeView)
    expect(screen.queryByRole('img', { name: /on time/i })).toBeNull();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('reads "On target" (never a below-target flag) when the band is good', () => {
    mockUseMetric.mockReturnValue({
      loading: false,
      data: { ...KPI, value: 96, band: 'good' },
      error: null,
    });
    render(<DeliveryGadgetView config={{}} />);
    expect(screen.getByText('On target')).toBeInTheDocument();
    expect(screen.queryByText(/below target/i)).toBeNull();
  });

  it('renders the at-risk list and drills to the issue on click', () => {
    render(<DeliveryGadgetView config={{}} />);
    expect(screen.getByText(/UGVL-1/)).toBeInTheDocument();
    expect(screen.getByText(/Late epic/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/UGVL-1/));
    expect(mockRouterOpen).toHaveBeenCalledWith('/browse/UGVL-1');
  });

  it('seam: a global module + date window is forwarded into the on-time-pct getMetric call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false,
      filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      error: null,
    });
    render(<DeliveryGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseMetric).toHaveBeenCalledWith('on-time-pct', { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } })
    );
  });
});
