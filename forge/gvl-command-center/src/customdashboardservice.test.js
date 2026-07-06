// Tests for customdashboardservice.js — storage read/write glue.
// Validates that saveCustomDashboards wraps storage.set in try/catch and
// returns {ok:false, error:'save-failed'} instead of an unhandled rejection
// when Forge storage throws (e.g. per-key size limit exceeded).
// T-043 Slice 2: getCustomDashboards prepends PRESET_DASHBOARDS; saveCustomDashboards
// filters preset ids before storage.set so presets are never persisted.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// RED-first: wrap storage.set in try/catch is not yet implemented.
const mockGet = vi.fn();
const mockSet = vi.fn();
vi.mock('@forge/api', () => ({
  storage: { get: (...a) => mockGet(...a), set: (...a) => mockSet(...a) },
}));

// Mock the preset lib so service tests are isolated from the real preset data.
// vi.mock is hoisted — factory cannot reference outer variables; inline the object.
vi.mock('./lib/roledashboards', () => ({
  PRESET_DASHBOARDS: [{ id: 'role-test', name: 'Test Role', preset: true, gadgets: [] }],
  PRESET_DASHBOARD_IDS: new Set(['role-test']),
}));
// Matching const for use in test assertions (regular top-level, not inside factory).
const MOCK_PRESET = { id: 'role-test', name: 'Test Role', preset: true, gadgets: [] };

import { getCustomDashboards, saveCustomDashboards } from './customdashboardservice';

beforeEach(() => {
  mockGet.mockReset();
  mockSet.mockReset();
  mockSet.mockResolvedValue(undefined); // default: set succeeds
});

describe('getCustomDashboards', () => {
  it('prepends preset dashboards even when nothing is stored', async () => {
    mockGet.mockResolvedValue(null);
    const r = await getCustomDashboards();
    expect(r.ok).toBe(true);
    expect(r.dashboards).toHaveLength(1);
    expect(r.dashboards[0]).toEqual(MOCK_PRESET);
  });

  it('prepends presets ahead of stored dashboards', async () => {
    const stored = [{ id: 'd1', name: 'Sprint Board', gadgets: [] }];
    mockGet.mockResolvedValue({ dashboards: stored });
    const r = await getCustomDashboards();
    expect(r.ok).toBe(true);
    expect(r.dashboards).toHaveLength(2);
    expect(r.dashboards[0]).toEqual(MOCK_PRESET);  // preset first
    expect(r.dashboards[1]).toEqual(stored[0]);    // stored second
  });
});

describe('saveCustomDashboards', () => {
  it('returns {ok:false} on invalid payload (validation guard)', async () => {
    const r = await saveCustomDashboards(null);
    expect(r.ok).toBe(false);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('calls storage.set and returns {ok:true} on valid payload', async () => {
    const dashboards = [{ id: 'd1', name: 'Board', gadgets: [{ key: 'gvl-delivery', config: {} }] }];
    const r = await saveCustomDashboards(dashboards);
    expect(mockSet).toHaveBeenCalledWith('custom-dashboards', { dashboards });
    expect(r).toEqual({ ok: true });
  });

  it('returns {ok:false, error:"save-failed"} when storage.set throws (try/catch guard)', async () => {
    mockSet.mockRejectedValue(new Error('Forge storage limit exceeded'));
    const dashboards = [{ id: 'd1', name: 'Board', gadgets: [] }];
    const r = await saveCustomDashboards(dashboards);
    expect(r.ok).toBe(false);
    expect(r.error).toBe('save-failed');
  });

  // T-043 Slice 2: preset-filter — presets must never land in storage
  it('strips dashboards with a preset id before storage.set', async () => {
    const adminDash = { id: 'd1', name: 'Board', gadgets: [{ key: 'gvl-delivery', config: {} }] };
    const withPreset = [MOCK_PRESET, adminDash];
    const r = await saveCustomDashboards(withPreset);
    expect(r.ok).toBe(true);
    // Only the admin dashboard (not the preset) should reach storage.set
    expect(mockSet).toHaveBeenCalledWith('custom-dashboards', { dashboards: [adminDash] });
  });

  it('strips dashboards with preset:true even when id is not in PRESET_DASHBOARD_IDS', async () => {
    const unknownPreset = { id: 'role-unknown', name: 'Unknown', preset: true, gadgets: [] };
    const adminDash = { id: 'd1', name: 'Board', gadgets: [{ key: 'gvl-delivery', config: {} }] };
    const r = await saveCustomDashboards([unknownPreset, adminDash]);
    expect(r.ok).toBe(true);
    expect(mockSet).toHaveBeenCalledWith('custom-dashboards', { dashboards: [adminDash] });
  });

  it('stores an empty array when only presets are in the payload', async () => {
    const r = await saveCustomDashboards([MOCK_PRESET]);
    expect(r.ok).toBe(true);
    expect(mockSet).toHaveBeenCalledWith('custom-dashboards', { dashboards: [] });
  });
});
