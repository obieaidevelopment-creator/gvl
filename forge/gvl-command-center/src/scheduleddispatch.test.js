// T-053 follow-on: proves scheduledDaily (the manifest gvl-daily handler) actually wires the
// four consolidated daily jobs — reconcile, snapshot, flow-aging, rollup — and that error
// isolation holds at the real wiring, not just in the generic runIsolated mechanism
// (src/lib/dispatch.test.js covers the mechanism itself in isolation).
import {
  describe, it, expect, vi, beforeEach,
} from 'vitest';

vi.mock('./automation', () => ({ runReconcile: vi.fn(async () => ({ created: 1 })) }));
vi.mock('./snapshotservice', () => ({ runSnapshot: vi.fn(async () => ({ date: '2026-07-05' })) }));
vi.mock('./flowservice', () => ({ runAgingSweep: vi.fn(async () => ({ nudged: 0 })) }));
vi.mock('./rollupservice', () => ({ runRollup: vi.fn(async () => ({ ok: true, updated: 2 })) }));

import { runReconcile } from './automation';
import { runSnapshot } from './snapshotservice';
import { runAgingSweep } from './flowservice';
import { runRollup } from './rollupservice';
import { scheduledDaily } from './scheduleddispatch';

beforeEach(() => { vi.clearAllMocks(); });

describe('scheduledDaily', () => {
  it('invokes all four constituent daily jobs exactly once', async () => {
    await scheduledDaily();
    expect(runReconcile).toHaveBeenCalledTimes(1);
    expect(runSnapshot).toHaveBeenCalledTimes(1);
    expect(runAgingSweep).toHaveBeenCalledTimes(1);
    expect(runRollup).toHaveBeenCalledTimes(1);
  });

  it('returns each job\'s outcome tagged by name', async () => {
    const results = await scheduledDaily();
    expect(results).toEqual([
      { name: 'reconcile', ok: true, result: { created: 1 } },
      { name: 'snapshot', ok: true, result: { date: '2026-07-05' } },
      { name: 'flowAging', ok: true, result: { nudged: 0 } },
      { name: 'rollup', ok: true, result: { ok: true, updated: 2 } },
    ]);
  });

  it('error-isolation: one job throwing does not stop the others from running', async () => {
    runSnapshot.mockRejectedValueOnce(new Error('storage write failed'));
    const results = await scheduledDaily();
    expect(runReconcile).toHaveBeenCalledTimes(1);
    expect(runSnapshot).toHaveBeenCalledTimes(1);
    expect(runAgingSweep).toHaveBeenCalledTimes(1); // ran despite snapshot throwing
    expect(runRollup).toHaveBeenCalledTimes(1); // ran despite snapshot throwing
    expect(results.find((r) => r.name === 'snapshot')).toEqual({
      name: 'snapshot', ok: false, error: 'storage write failed',
    });
    expect(results.find((r) => r.name === 'flowAging').ok).toBe(true);
    expect(results.find((r) => r.name === 'rollup').ok).toBe(true);
  });
});
