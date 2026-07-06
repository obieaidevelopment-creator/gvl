// T-041 P1 Task 3 — filterlistservice.js: listJiraFilters (asUser GET /rest/api/3/filter/search).
//
// Permission model: runs as the INVOKING USER (asUser), never as-app. Fail-closed:
// any non-ok or thrown read → {ok:false,error}. Empty list → {ok:true,filters:[]}.
import {
  describe, it, expect, vi, beforeEach,
} from 'vitest';

const asUserRequestJira = vi.hoisted(() => vi.fn());

vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira: asUserRequestJira }) },
  route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
}));

// eslint-disable-next-line import/first
import { listJiraFilters } from './filterlistservice';

const filtersResp = (values) => ({
  ok: true,
  json: async () => ({ values }),
});

beforeEach(() => { asUserRequestJira.mockReset(); });

describe('listJiraFilters: asUser GET /rest/api/3/filter/search', () => {
  it('success: maps response to [{id,name}] array', async () => {
    asUserRequestJira.mockResolvedValue(filtersResp([
      { id: '10001', name: 'My team filter', description: 'ignored' },
      { id: '10002', name: 'Sprint filter', owner: { ignored: true } },
    ]));
    const result = await listJiraFilters();
    expect(result.ok).toBe(true);
    expect(result.filters).toEqual([
      { id: '10001', name: 'My team filter' },
      { id: '10002', name: 'Sprint filter' },
    ]);
  });

  it('empty list → {ok:true, filters:[]} (honest empty, not an error)', async () => {
    asUserRequestJira.mockResolvedValue(filtersResp([]));
    const result = await listJiraFilters();
    expect(result).toEqual({ ok: true, filters: [] });
  });

  it('non-ok response (!ok) → {ok:false, error} (never crashes, never returns partial data)', async () => {
    asUserRequestJira.mockResolvedValue({ ok: false, json: async () => ({ errorMessages: ['Forbidden'] }) });
    const result = await listJiraFilters();
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('requestJira throws → {ok:false, error} (fail-closed)', async () => {
    asUserRequestJira.mockRejectedValue(new Error('no user context'));
    const result = await listJiraFilters();
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('uses asUser (not asApp) — asUserRequestJira is invoked', async () => {
    asUserRequestJira.mockResolvedValue(filtersResp([]));
    await listJiraFilters();
    expect(asUserRequestJira).toHaveBeenCalledTimes(1);
    // Verify the route contains the filter/search path
    const [routeArg] = asUserRequestJira.mock.calls[0];
    expect(routeArg).toContain('/rest/api/3/filter/search');
  });

  it('response body without values array → treats as empty list', async () => {
    asUserRequestJira.mockResolvedValue({ ok: true, json: async () => ({}) });
    const result = await listJiraFilters();
    expect(result).toEqual({ ok: true, filters: [] });
  });
});
