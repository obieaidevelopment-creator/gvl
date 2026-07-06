import { describe, it, expect, vi } from 'vitest';
import { runIsolated } from './dispatch';

describe('runIsolated', () => {
  it('invokes every job in sequence and collects each result', async () => {
    const order = [];
    const jobs = [
      { name: 'a', fn: async () => { order.push('a'); return { x: 1 }; } },
      { name: 'b', fn: async () => { order.push('b'); return { y: 2 }; } },
      { name: 'c', fn: async () => { order.push('c'); return { z: 3 }; } },
    ];
    const results = await runIsolated(jobs);
    expect(order).toEqual(['a', 'b', 'c']); // sequential, not concurrent
    expect(results).toEqual([
      { name: 'a', ok: true, result: { x: 1 } },
      { name: 'b', ok: true, result: { y: 2 } },
      { name: 'c', ok: true, result: { z: 3 } },
    ]);
  });

  it('error-isolation: a job that throws does not stop the others from running', async () => {
    const b = vi.fn(async () => { throw new Error('boom'); });
    const c = vi.fn(async () => ({ ok: true }));
    const jobs = [
      { name: 'a', fn: async () => 'fine' },
      { name: 'b', fn: b },
      { name: 'c', fn: c },
    ];
    const results = await runIsolated(jobs);
    expect(b).toHaveBeenCalledTimes(1);
    expect(c).toHaveBeenCalledTimes(1); // ran despite b throwing
    expect(results[0]).toEqual({ name: 'a', ok: true, result: 'fine' });
    expect(results[1]).toEqual({ name: 'b', ok: false, error: 'boom' });
    expect(results[2]).toEqual({ name: 'c', ok: true, result: { ok: true } });
  });

  it('does not crash the dispatcher when a job rejects with a non-Error value', async () => {
    const jobs = [
      { name: 'a', fn: async () => { throw 'stringy failure'; } },
      { name: 'b', fn: async () => 'ok' },
    ];
    const results = await runIsolated(jobs);
    expect(results[0]).toEqual({ name: 'a', ok: false, error: 'stringy failure' });
    expect(results[1]).toEqual({ name: 'b', ok: true, result: 'ok' });
  });

  it('returns [] for an empty job list', async () => {
    expect(await runIsolated([])).toEqual([]);
  });
});
