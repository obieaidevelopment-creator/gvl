import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useResolver } from './useResolver';

beforeEach(() => { invoke.mockReset(); });

describe('useResolver', () => {
  it('does not fetch and is not loading when resolverName is falsy', () => {
    const { result } = renderHook(() => useResolver(null));
    expect(result.current).toEqual({ loading: false, data: null, error: null });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('invokes the named resolver and exposes the {ok:true} payload as data', async () => {
    invoke.mockResolvedValue({ ok: true, statusDist: [{ name: 'Done', value: 3 }] });
    const { result } = renderHook(() => useResolver('getFlowGadget'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getFlowGadget', undefined);
    expect(result.current.data).toEqual({ ok: true, statusDist: [{ name: 'Done', value: 3 }] });
    expect(result.current.error).toBeNull();
  });

  it('forwards a payload when one is supplied', async () => {
    invoke.mockResolvedValue({ ok: true });
    renderHook(() => useResolver('getThing', { module: 'CVI' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('getThing', { module: 'CVI' }));
  });

  it('surfaces {ok:false} as an error', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'boom' });
    const { result } = renderHook(() => useResolver('getFlowGadget'));
    await waitFor(() => expect(result.current.error).toBe('boom'));
    expect(result.current.data).toBeNull();
  });

  it('surfaces a rejected invoke as an error', async () => {
    invoke.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useResolver('getFlowGadget'));
    await waitFor(() => expect(result.current.error).toBe('network'));
  });
});
