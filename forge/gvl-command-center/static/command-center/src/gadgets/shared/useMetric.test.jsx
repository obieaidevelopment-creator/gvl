import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useMetric } from './useMetric';

// Block body: arrow-function with no braces implicitly returns invoke.mockReset()'s
// return value (the mock itself, a function). Vitest 3's getBeforeHookCleanupCallback
// registers any function returned by a beforeEach as a post-test cleanup hook. After
// the rejection test that cleanup would call invoke() — which returns a rejected
// Promise that Vitest's cleanup runner surfaces as a test failure. Using a block body
// forces the return value to be undefined, so no cleanup is registered.
beforeEach(() => { invoke.mockReset(); });

describe('useMetric', () => {
  it('returns empty (no fetch) when metricId is falsy', () => {
    const { result } = renderHook(() => useMetric(null));
    expect(result.current).toEqual({ loading: false, data: null, error: null });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('fetches getMetric and returns data on success', async () => {
    invoke.mockResolvedValue({ ok: true, id: 'ccb-open', value: 3 });
    const { result } = renderHook(() => useMetric('ccb-open'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'ccb-open' });
    expect(result.current.data).toEqual({ ok: true, id: 'ccb-open', value: 3 });
    expect(result.current.error).toBeNull();
  });

  it('treats {ok:false} as an error', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'unknown metric: x' });
    const { result } = renderHook(() => useMetric('x'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('unknown metric: x');
    expect(result.current.data).toBeNull();
  });

  it('treats an invoke rejection as an error', async () => {
    invoke.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useMetric('ccb-open'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('network');
  });

  it('passes filters to getMetric when provided', async () => {
    invoke.mockResolvedValue({ ok: true, id: 'ccb-open', value: 3 });
    const filters = { module: 'CVI' };
    const { result } = renderHook(() => useMetric('ccb-open', filters));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'ccb-open', filters: { module: 'CVI' } });
    expect(result.current.data).toEqual({ ok: true, id: 'ccb-open', value: 3 });
  });

  it('omits filters key from payload when filters is undefined', async () => {
    invoke.mockResolvedValue({ ok: true, id: 'ccb-open', value: 3 });
    const { result } = renderHook(() => useMetric('ccb-open'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'ccb-open' });
  });

  it('re-fetches when filters content changes', async () => {
    invoke.mockResolvedValue({ ok: true, id: 'ccb-open', value: 3 });
    const { result, rerender } = renderHook(
      ({ f }) => useMetric('ccb-open', f),
      { initialProps: { f: null } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledTimes(1);
    rerender({ f: { module: 'CVI' } });
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
    expect(invoke).toHaveBeenLastCalledWith('getMetric', { metricId: 'ccb-open', filters: { module: 'CVI' } });
  });
});
