// Tests for lib.js — searchJqlSafe pagination.
// These target the real pagination implementation (nextPageToken loop) by mocking
// @forge/api at the requestJira level. This is the "real pagination proof" required
// by the G1 fix-brief: the existing detectAbandoned 150-issue test in abandoned.test.js
// feeds a pre-built array and never exercises the paging loop itself.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@forge/api', () => {
  const requestJira = vi.fn();
  return {
    default: { asApp: () => ({ requestJira }) },
    route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
    storage: { get: vi.fn(), set: vi.fn() },
    // Named export so tests can import the spy
    __requestJira: requestJira,
  };
});

import { __requestJira } from '@forge/api';
import { searchJqlSafe } from './lib';

// Helper: build a fake requestJira response
const page = (issues, nextPageToken) => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ issues, ...(nextPageToken ? { nextPageToken } : {}) }),
});
const errorPage = () => ({
  ok: false,
  status: 400,
  headers: { get: () => null },
  json: async () => ({ errorMessages: ['Bad Request'] }),
});
const issueList = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({ key: `UGVL-${i + 1 + offset}` }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('searchJqlSafe — multi-page pagination (nextPageToken)', () => {
  it('fetches all pages across two nextPageToken pages and returns ok: true with all issues', async () => {
    // Page 1: 100 issues + token; Page 2: 50 issues, no token
    __requestJira
      .mockResolvedValueOnce(page(issueList(100, 0), 'cursor-page2'))
      .mockResolvedValueOnce(page(issueList(50, 100), undefined));

    const result = await searchJqlSafe('project=UGVL', ['key'], 5000);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(150);
    expect(__requestJira).toHaveBeenCalledTimes(2);
    // Second call must include nextPageToken in the body
    const secondCall = __requestJira.mock.calls[1];
    const body = JSON.parse(secondCall[1].body);
    expect(body.nextPageToken).toBe('cursor-page2');
  });

  it('fetches three pages (>200 rows) and stops when no further token', async () => {
    __requestJira
      .mockResolvedValueOnce(page(issueList(100, 0), 'tok-1'))
      .mockResolvedValueOnce(page(issueList(100, 100), 'tok-2'))
      .mockResolvedValueOnce(page(issueList(30, 200), undefined));

    const result = await searchJqlSafe('project=UGVL', ['key'], 10000);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(230);
    expect(__requestJira).toHaveBeenCalledTimes(3);
  });

  it('respects the cap — stops mid-pagination when cap is reached', async () => {
    // Would return 3 pages of 100 but cap is 100 — only 1 call expected
    __requestJira.mockResolvedValue(page(issueList(100, 0), 'tok-next'));

    const result = await searchJqlSafe('project=UGVL', ['key'], 100);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(100);
    expect(__requestJira).toHaveBeenCalledTimes(1);
  });

  it('returns ok: false when the first page returns a non-ok response', async () => {
    __requestJira.mockResolvedValue(errorPage());

    const result = await searchJqlSafe('project=UGVL', ['key'], 5000);

    expect(result.ok).toBe(false);
    expect(result.error).toBe('jql_search_failed');
  });

  it('returns ok: false when a mid-pagination page fails (partial issues already fetched)', async () => {
    __requestJira
      .mockResolvedValueOnce(page(issueList(100, 0), 'tok-next'))
      .mockResolvedValueOnce(errorPage());

    const result = await searchJqlSafe('project=UGVL', ['key'], 5000);

    expect(result.ok).toBe(false);
    expect(result.error).toBe('jql_search_failed');
  });

  it('returns ok: true with 0 issues when the first page is ok but empty (genuine empty result)', async () => {
    __requestJira.mockResolvedValue(page([], undefined));

    const result = await searchJqlSafe('project=UGVL AND updatedDate < -365d', ['key'], 5000);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.error).toBeUndefined();
  });
});
