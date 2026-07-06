import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useReport } from './useReport';

// Block body (Vitest-3 cleanup gotcha): an implicit-return arrow would register invoke as a
// post-test cleanup hook, and the rejection test's cleanup would surface a rejected promise.
beforeEach(() => { invoke.mockReset(); });

const RD = {
  id: 'r1', name: 'Open by type',
  source: { type: 'jql', jql: 'project = CVI' },
  measure: { agg: 'count' },
  dimensions: [],
  viz: { type: 'kpi' },
};
const SCALAR_ENVELOPE = {
  ok: true, shape: 'scalar', data: { value: 5, band: null },
  meta: { count: 5, truncated: false }, viz: { type: 'kpi' }, thresholds: null, target: null,
};

describe('useReport', () => {
  it('does not fetch when reportDef is falsy', () => {
    const { result } = renderHook(() => useReport(null));
    expect(result.current).toEqual({ loading: false, data: null, error: null });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('does not fetch when reportDef has no measure (invalid)', () => {
    const { result } = renderHook(() => useReport({ source: { type: 'jql', jql: 'x' } }));
    expect(result.current.loading).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('invokes runReport with the reportDef and returns the envelope as data', async () => {
    invoke.mockResolvedValue(SCALAR_ENVELOPE);
    const { result } = renderHook(() => useReport(RD));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('runReport', { reportDef: RD });
    expect(result.current.data).toEqual(SCALAR_ENVELOPE);
    expect(result.current.error).toBeNull();
  });

  it('treats a fail-closed no-data envelope (ok:true, meta.error) as DATA, not an error', async () => {
    // runReport is always ok:true — fail-closed carries the reason in meta.error and empties
    // data. The hook must surface the envelope so ReportView can render an honest "No data";
    // it must NOT route this to the error state (that would hide the null-honoring render).
    const failClosed = {
      ok: true, shape: 'scalar', data: { value: null, band: null },
      meta: { count: 0, truncated: false, error: 'scope' }, viz: { type: 'kpi' },
    };
    invoke.mockResolvedValue(failClosed);
    const { result } = renderHook(() => useReport(RD));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(failClosed);
    expect(result.current.error).toBeNull();
  });

  it('sets error only on an invoke rejection (true transport failure)', async () => {
    invoke.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useReport(RD));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('network');
    expect(result.current.data).toBeNull();
  });

  it('does NOT re-invoke when only viz changes (viz is a render toggle, not a re-query)', async () => {
    invoke.mockResolvedValue(SCALAR_ENVELOPE);
    const { rerender, result } = renderHook(({ rd }) => useReport(rd), { initialProps: { rd: RD } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledTimes(1);
    rerender({ rd: { ...RD, viz: { type: 'bar' } } });
    // No new invoke — give any spurious effect a chance to fire.
    await new Promise((r) => setTimeout(r, 20));
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('re-invokes when a query field changes (e.g. measure.agg)', async () => {
    invoke.mockResolvedValue(SCALAR_ENVELOPE);
    const { rerender, result } = renderHook(({ rd }) => useReport(rd), { initialProps: { rd: RD } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledTimes(1);
    rerender({ rd: { ...RD, measure: { agg: 'sum', field: 'story_points' } } });
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  });
});
