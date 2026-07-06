import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mockUseResolver = vi.fn();
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));

import { SleGadgetView } from './SleGadgetView';

const POPULATED = {
  ok: true, n: 10, targetDays: 14, targetPct: 85,
  p50: 9, p85: 21, p95: 30, commitmentDays: 21, attainmentPct: 60, met: false,
};

beforeEach(() => {
  mockUseResolver.mockReset();
  mockUseResolver.mockReturnValue({ loading: false, data: POPULATED, error: null });
});

describe('SleGadgetView', () => {
  it('shows loading while the composite is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<SleGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the resolver errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'boom' });
    render(<SleGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
  });

  it('renders attainment %, percentile tiles, and a below-target lozenge for a populated history', () => {
    render(<SleGadgetView config={{}} />);
    expect(screen.getByText('60%')).toBeInTheDocument();        // attainment KPI
    expect(screen.getByText('Median (p50)')).toBeInTheDocument();
    expect(screen.getByText('21d')).toBeInTheDocument();        // p85 tile
    expect(screen.getByText('Below target')).toBeInTheDocument();
  });

  it('EMPTY population (n:0) renders a no-data message, NOT a confident 0% / 0d band (T-027)', () => {
    mockUseResolver.mockReturnValue({
      loading: false, error: null,
      data: { ok: true, n: 0, targetDays: 14, targetPct: 85, p50: null, p85: null, p95: null, commitmentDays: null, attainmentPct: null, met: null },
    });
    render(<SleGadgetView config={{}} />);
    expect(screen.getByText(/no cycle-time data/i)).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.queryByText('0d')).not.toBeInTheDocument();
  });

  it('seam: the configured target is forwarded to the getSleGadget resolver', async () => {
    render(<SleGadgetView config={{ targetDays: 7, targetPct: 95 }} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith('getSleGadget', { targetDays: 7, targetPct: 95 }));
  });

  it('seam: an empty config defaults the target to 85%/14d', async () => {
    render(<SleGadgetView config={{}} />);
    await waitFor(() =>
      expect(mockUseResolver).toHaveBeenCalledWith('getSleGadget', { targetDays: 14, targetPct: 85 }));
  });
});
