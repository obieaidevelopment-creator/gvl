import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useGlobalFilter } from './useGlobalFilter';

beforeEach(() => { invoke.mockReset(); });

describe('useGlobalFilter', () => {
  it('starts in loading state', () => {
    invoke.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useGlobalFilter());
    expect(result.current.loading).toBe(true);
    expect(result.current.filter).toBeNull();
  });

  it('returns filter on success', async () => {
    invoke.mockResolvedValue({ ok: true, filter: { module: 'CVI', dateRange: 30 } });
    const { result } = renderHook(() => useGlobalFilter());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getGlobalFilter');
    expect(result.current.filter).toEqual({ module: 'CVI', dateRange: 30 });
    expect(result.current.error).toBeNull();
  });

  it('treats {ok:false} response as an error', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'storage error' });
    const { result } = renderHook(() => useGlobalFilter());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('storage error');
    expect(result.current.filter).toBeNull();
  });

  it('treats an invoke rejection as an error', async () => {
    invoke.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useGlobalFilter());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('network');
    expect(result.current.filter).toBeNull();
  });
});
