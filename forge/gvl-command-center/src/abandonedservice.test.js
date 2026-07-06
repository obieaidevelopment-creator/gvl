// Tests for the abandoned-work detection executor (abandonedservice.js).
// Covers: Blocker 1 (failure-path / null-honoring), Blocker 2 (read-only invariant),
// and regression guards for D-016/T-021.
import { describe, it, expect, beforeEach, vi } from 'vitest';

// ---- Mocks (hoisted by vitest) ----

vi.mock('@forge/api', () => ({
  storage: { get: vi.fn(), set: vi.fn() },
  route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
}));

// Mock ./lib — jira (direct calls from fetchUserActiveMap) + searchJqlSafe (signal fetches).
// searchJql is kept available for fetchParentStatusMap / fetchParentOwnerMap (parent enrichment).
vi.mock('./lib', () => ({
  jira: vi.fn(),
  searchJql: vi.fn(async () => []),
  searchJqlSafe: vi.fn(async () => ({ ok: true, issues: [] })),
  logEvent: vi.fn(),
}));

// Mock config + fieldmap — pure Forge-API glue; supply minimal shape that satisfies executor.
vi.mock('./config', () => ({
  getFieldMapping: vi.fn(async () => ({
    effective: {
      projects: { main: 'UGVL' },
      customFields: { module: 'customfield_10746' },
    },
  })),
}));

vi.mock('./lib/fieldmap', () => ({
  customfieldKey: vi.fn((f) => f || 'customfield_10746'),
}));

// ---- Imports (must be after vi.mock declarations due to hoisting) ----

import { storage } from '@forge/api';
import { jira, searchJqlSafe } from './lib';
import { runAbandonedDetection, getAbandonedWork } from './abandonedservice';

// ---- Constants ----

const NOW_MS = Date.parse('2026-07-03T12:00:00Z');
const NOW_ISO = new Date(NOW_MS).toISOString();
const ABANDONED_KEY = 'abandoned:snapshot';

// ---- beforeEach ----

beforeEach(() => {
  vi.clearAllMocks();
  // Default: all signal fetches succeed with empty issue sets (genuine all-clear).
  searchJqlSafe.mockResolvedValue({ ok: true, issues: [] });
  // Default: user API reads succeed (active user).
  jira.mockResolvedValue({ ok: true, status: 200, json: { active: true } });
  // Default: no prior snapshot in storage.
  storage.get.mockResolvedValue(null);
  storage.set.mockResolvedValue(undefined);
});

// ===== Blocker 2 — Read-only invariant guard =====

describe('read-only invariant (D-016/T-021 — Blocker 2)', () => {
  it('executor invokes only GET /user verbs via jira() — no Jira write verbs', async () => {
    // Add an assignee to exercise the user-API path (fetchUserActiveMap).
    searchJqlSafe.mockImplementation(async (jql) => {
      // S2/S5 base fetch: include one open issue with an assignee
      if (jql.includes('statusCategory != Done')) {
        return {
          ok: true,
          issues: [{ key: 'UGVL-1', fields: { assignee: { accountId: 'user-a' }, parent: null } }],
        };
      }
      return { ok: true, issues: [] };
    });

    await runAbandonedDetection(NOW_MS);

    // Every direct jira() call must be a GET to /user.
    // If a write (POST /issue/X/comment, PUT /issue/X, etc.) were ever added,
    // this assertion would fail — that is the guard's intent.
    for (const [method, routeStr] of jira.mock.calls) {
      expect(method).toBe('GET');
      expect(routeStr).toMatch(/\/rest\/api\/3\/user/);
    }

    // The executor must persist the snapshot.
    expect(storage.set).toHaveBeenCalledWith(ABANDONED_KEY, expect.any(Object));
  });

  // Teeth demonstration: temporarily add jira('POST', route`/rest/api/3/issue/X/comment`, {})
  // to runAbandonedDetection, rerun this test — it fails (method !== 'GET').
  // Remove the injection → green again. Verified during development.

  it('pure detection lib (abandoned.js) has no @forge/* imports', async () => {
    // Read the source file and assert no Forge import — guards against the pure lib
    // accidentally gaining a @forge dependency and losing its unit-testability.
    const { readFileSync } = await import('node:fs');
    const { resolve, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(dir, './lib/abandoned.js'), 'utf8');
    // Match only import/require forms, not comments like "// No @forge/*"
    expect(src).not.toMatch(/from\s+['"]@forge\//);
    expect(src).not.toMatch(/require\s*\(\s*['"]@forge\//);
  });
});

// ===== Blocker 1 — Failure-path / null-honoring =====

describe('runAbandonedDetection — failure path (Blocker 1)', () => {
  it('S4 non-ok read → ok: false returned, degraded: true in stored snapshot', async () => {
    // S4 fails (e.g. "Resolved" status name mismatch → 400)
    searchJqlSafe
      .mockResolvedValueOnce({ ok: true, issues: [] })   // S1
      .mockResolvedValueOnce({ ok: true, issues: [] })   // S3
      .mockResolvedValueOnce({ ok: false, issues: [], error: 'jql_search_failed' }) // S4 FAILS
      .mockResolvedValueOnce({ ok: true, issues: [] })   // S6
      .mockResolvedValueOnce({ ok: true, issues: [] });  // S2/S5 base

    const result = await runAbandonedDetection(NOW_MS);

    expect(result.ok).toBe(false);
    expect(result.degraded).toBe(true);
    expect(result.signalErrors).toContain('S4');

    // storage.set called once — with a degraded snapshot, NOT a confident 0.
    expect(storage.set).toHaveBeenCalledTimes(1);
    const [, stored] = storage.set.mock.calls[0];
    expect(stored.degraded).toBe(true);
    // totalFlagged must NOT be a confident 0 when a read failed.
    expect(stored.totalFlagged).toBeNull();
  });

  it('prior good snapshot is preserved (items + generatedAt) when reads fail', async () => {
    const priorSnapshot = {
      generatedAt: '2026-07-01T00:00:00.000Z',
      totalFlagged: 3,
      items: [
        { key: 'UGVL-10', scenarios: ['S1'], summary: 'Old orphan' },
      ],
      scenarioCounts: { S1: 1, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
      thresholds: { s1StaleThreshold: 30 },
    };
    // Storage has a prior snapshot; all new reads fail.
    storage.get.mockImplementation(async (k) => (k === ABANDONED_KEY ? priorSnapshot : null));
    searchJqlSafe.mockResolvedValue({ ok: false, issues: [], error: 'jql_search_failed' });

    await runAbandonedDetection(NOW_MS);

    const [, stored] = storage.set.mock.calls[0];
    // Original generatedAt is preserved (not replaced with a fresh timestamp).
    expect(stored.generatedAt).toBe('2026-07-01T00:00:00.000Z');
    // Original items and count preserved.
    expect(stored.totalFlagged).toBe(3);
    expect(stored.items).toHaveLength(1);
    // Degraded flag and attempt timestamp added.
    expect(stored.degraded).toBe(true);
    expect(stored.lastAttemptAt).toBe(NOW_ISO);
    expect(stored.signalErrors.length).toBeGreaterThan(0);
  });

  it('no prior snapshot + failure → degraded snapshot with null totalFlagged (never confident 0)', async () => {
    storage.get.mockResolvedValue(null); // no prior snapshot
    searchJqlSafe.mockResolvedValue({ ok: false, issues: [], error: 'jql_search_failed' });

    await runAbandonedDetection(NOW_MS);

    const [, stored] = storage.set.mock.calls[0];
    expect(stored.degraded).toBe(true);
    expect(stored.totalFlagged).toBeNull(); // null, not 0
    expect(stored.generatedAt).toBeNull();
  });

  it('getAbandonedWork surfaces degraded flag + null totalFlagged from stored snapshot', async () => {
    storage.get.mockResolvedValue({
      degraded: true,
      totalFlagged: null,
      items: [],
      generatedAt: null,
      scenarioCounts: { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
      lastAttemptAt: NOW_ISO,
      signalErrors: ['S4'],
    });

    const result = await getAbandonedWork();
    // The resolver returns ok: true (the call itself succeeded) but surfaces degraded.
    expect(result.ok).toBe(true);
    expect(result.degraded).toBe(true);
    expect(result.totalFlagged).toBeNull();
    expect(result.signalErrors).toContain('S4');
  });
});

// ===== Happy path =====

describe('runAbandonedDetection — happy path', () => {
  it('genuine empty read (ok + 0 hits) stores a non-degraded snapshot with totalFlagged: 0', async () => {
    // All signal fetches succeed with empty results.
    searchJqlSafe.mockResolvedValue({ ok: true, issues: [] });

    const result = await runAbandonedDetection(NOW_MS);

    expect(result.ok).toBe(true);
    expect(result.degraded).toBeUndefined();

    const [, stored] = storage.set.mock.calls[0];
    expect(stored.totalFlagged).toBe(0);
    expect(stored.degraded).toBeFalsy(); // no degraded flag on success
    expect(stored.generatedAt).toBe(NOW_ISO);
  });

  it('getAbandonedWork returns ok: true with items when snapshot is clean', async () => {
    const cleanSnapshot = {
      generatedAt: NOW_ISO,
      totalFlagged: 2,
      items: [{ key: 'UGVL-1', scenarios: ['S1'] }],
      scenarioCounts: { S1: 1, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
      thresholds: null,
    };
    storage.get.mockResolvedValue(cleanSnapshot);

    const result = await getAbandonedWork();
    expect(result.ok).toBe(true);
    expect(result.degraded).toBeUndefined();
    expect(result.totalFlagged).toBe(2);
  });

  it('getAbandonedWork returns totalFlagged: 0 when no snapshot exists (never-run case)', async () => {
    storage.get.mockResolvedValue(null);

    const result = await getAbandonedWork();
    expect(result.ok).toBe(true);
    expect(result.totalFlagged).toBe(0);
    expect(result.generatedAt).toBeNull();
  });
});
