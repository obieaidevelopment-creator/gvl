import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useSnapshots } from './useSnapshots';

beforeEach(() => { invoke.mockReset(); });

describe('useSnapshots', () => {
  it('returns empty immediately when metricId is falsy', () => {
    const { result } = renderHook(() => useSnapshots(null));
    expect(result.current).toEqual({ loading: false, points: [], error: null });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('resolves with points on success', async () => {
    const pts = [{ date: '2026-06-27', value: 80 }, { date: '2026-06-28', value: 85 }];
    invoke.mockResolvedValue({ ok: true, points: pts, count: 2, metricId: 'on-time-pct' });
    const { result } = renderHook(() => useSnapshots('on-time-pct'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getSnapshots', { metricId: 'on-time-pct' });
    expect(result.current.points).toEqual(pts);
    expect(result.current.error).toBeNull();
  });

  it('count:0 empty series is not an error', async () => {
    invoke.mockResolvedValue({ ok: true, points: [], count: 0, metricId: 'on-time-pct' });
    const { result } = renderHook(() => useSnapshots('on-time-pct'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.points).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('invoke rejection surfaces as error string', async () => {
    invoke.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() => useSnapshots('on-time-pct'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('network error');
    expect(result.current.points).toEqual([]);
  });
});
