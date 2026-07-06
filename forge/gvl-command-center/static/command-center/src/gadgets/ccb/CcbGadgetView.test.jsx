import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mockUseMetric = vi.fn();
const mockUseResolver = vi.fn();
const mockUseGlobalFilter = vi.fn();
vi.mock('../shared/useMetric', () => ({ useMetric: (...a) => mockUseMetric(...a) }));
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));
vi.mock('../shared/useGlobalFilter', () => ({ useGlobalFilter: () => mockUseGlobalFilter() }));

import { CcbGadgetView } from './CcbGadgetView';

const KPI = { ok: true, id: 'ccb-open', name: 'Open CCB changes', unit: 'count', value: 7, band: 'good', target: null, valueShape: 'scalar' };
// crDone (G1 F1): CR-only Done count — the trdCoveragePct denominator, independent of the
// both-type success/fail (successRatePct) population.
const COMPOSITE = { ok: true, total: 20, success: 8, fail: 2, pending: 5, postmortems: 3, trdMissing: 1, crDone: 6 };

beforeEach(() => {
  mockUseMetric.mockReset(); mockUseResolver.mockReset(); mockUseGlobalFilter.mockReset();
  mockUseGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
  mockUseMetric.mockReturnValue({ loading: false, data: KPI, error: null });
  mockUseResolver.mockReturnValue({ loading: false, data: COMPOSITE, error: null });
});

describe('CcbGadgetView', () => {
  it('shows loading while the composite is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<CcbGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the composite errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'ccb err' });
    render(<CcbGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('ccb err');
  });

  it('renders the open-CCB KPI from the registry seam', () => {
    render(<CcbGadgetView config={{}} />);
    expect(screen.getByText('Open CCB changes')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('renders the success-rate gauge, the TRD-coverage gauge and the count tiles', () => {
    render(<CcbGadgetView config={{}} />);
    // success 8 / (8+2) = 80% success rate → band-coloured GaugeTile (same idiom as TRD)
    expect(screen.getByRole('img', { name: 'Success rate: 80 of 100' })).toBeInTheDocument();
    expect(screen.getByText('Success rate')).toBeInTheDocument();
    expect(screen.getByText('TRD coverage')).toBeInTheDocument();
    expect(screen.getByText('Post-mortems')).toBeInTheDocument();
    expect(screen.getByText('TRD missing')).toBeInTheDocument();
  });

  it('failed-read composite (null success/fail) → success-rate gauge shows "No data", never "0%"', () => {
    // Simulate the null-field composite T-030 backend now produces on a failed count read
    mockUseResolver.mockReturnValue({
      loading: false,
      data: { ok: false, total: 20, success: null, fail: null, pending: 5, postmortems: 3, trdMissing: 1, crDone: null },
      error: null,
    });
    render(<CcbGadgetView config={{}} />);
    // No fabricated "0%" ratio must appear anywhere on the null read
    expect(screen.queryByText('0%')).toBeNull();
    // The success-rate GaugeTile aria-label reflects the null input ("— of 100"), centre "No data"
    expect(screen.getByRole('img', { name: 'Success rate: — of 100' })).toBeInTheDocument();
  });

  it('empty board (nothing closed) → both gauges show "No data" (neutral), never a danger "0"', () => {
    // A genuinely empty change board: 0 closed. successRate/TRD denominators are 0, so both
    // must render the honest "No data" centre — NOT a red 0 (indistinguishable from all-failed).
    mockUseResolver.mockReturnValue({
      loading: false,
      data: { ok: true, total: 0, success: 0, fail: 0, pending: 0, postmortems: 0, trdMissing: 0, crDone: 0 },
      error: null,
    });
    render(<CcbGadgetView config={{}} />);
    expect(screen.queryByText('0%')).toBeNull();
    // Both adjacent gauges honour the empty board together
    expect(screen.getAllByText('No data')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Success rate: — of 100' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'TRD coverage: — of 100' })).toBeInTheDocument();
  });

  it('seam: the global filter is forwarded into the ccb-open getMetric call', async () => {
    mockUseGlobalFilter.mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } }, error: null,
    });
    render(<CcbGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseMetric).toHaveBeenCalledWith('ccb-open', { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } })
    );
  });
});
