import {
  describe, it, expect, beforeEach, vi,
} from 'vitest';

// Mock @forge/api: drive a single controllable requestJira behind api.asUser().
// We expose it as a named export (__requestJira) so tests can arm its response.
vi.mock('@forge/api', () => {
  const requestJira = vi.fn();
  return {
    default: { asUser: () => ({ requestJira }) },
    route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
    __requestJira: requestJira,
  };
});

import { __requestJira } from '@forge/api';
import { requireAdmin, adminOnly } from './authz';

// mypermissions response shape: { permissions: { ADMINISTER: { havePermission } } }
const mp = (havePermission) => ({ json: async () => ({ permissions: { ADMINISTER: { havePermission } } }) });

beforeEach(() => { vi.clearAllMocks(); });

describe('requireAdmin — invoking-user global ADMINISTER check', () => {
  it('returns true when the invoking user holds ADMINISTER', async () => {
    __requestJira.mockResolvedValue(mp(true));
    expect(await requireAdmin()).toBe(true);
    // queries the INVOKING USER (asUser) mypermissions for ADMINISTER, not the app
    expect(__requestJira).toHaveBeenCalledTimes(1);
    expect(__requestJira.mock.calls[0][0]).toContain('/rest/api/3/mypermissions?permissions=ADMINISTER');
  });

  it('returns false when the user lacks ADMINISTER', async () => {
    __requestJira.mockResolvedValue(mp(false));
    expect(await requireAdmin()).toBe(false);
  });

  it('fails closed when the permission call throws (no/invalid context)', async () => {
    __requestJira.mockRejectedValue(new Error('no user context'));
    expect(await requireAdmin()).toBe(false);
  });

  it('fails closed on a malformed permission response', async () => {
    __requestJira.mockResolvedValue({ json: async () => ({}) });
    expect(await requireAdmin()).toBe(false);
  });

  it('fails closed when json() itself rejects', async () => {
    __requestJira.mockResolvedValue({ json: async () => { throw new Error('bad json'); } });
    expect(await requireAdmin()).toBe(false);
  });
});

describe('adminOnly — mutating-resolver guard', () => {
  it('rejects a non-admin with { ok:false, error:"forbidden" } and does NOT call the wrapped fn', async () => {
    __requestJira.mockResolvedValue(mp(false));
    const inner = vi.fn().mockResolvedValue({ ok: true });
    const res = await adminOnly(inner)({ payload: { x: 1 } });
    expect(res).toEqual({ ok: false, error: 'forbidden' });
    expect(inner).not.toHaveBeenCalled(); // armed write-spy: no write performed
  });

  it('fails closed (no fn call) when the permission check errors', async () => {
    __requestJira.mockRejectedValue(new Error('boom'));
    const inner = vi.fn().mockResolvedValue({ ok: true });
    const res = await adminOnly(inner)({ payload: {} });
    expect(res).toEqual({ ok: false, error: 'forbidden' });
    expect(inner).not.toHaveBeenCalled();
  });

  it('calls the wrapped fn and returns its result for an admin', async () => {
    __requestJira.mockResolvedValue(mp(true));
    const inner = vi.fn().mockResolvedValue({ ok: true, saved: 1 });
    const req = { payload: { y: 2 } };
    const res = await adminOnly(inner)(req);
    expect(inner).toHaveBeenCalledWith(req);
    expect(res).toEqual({ ok: true, saved: 1 });
  });
});
