import { describe, it, expect } from 'vitest';
import { throughputWeeklyStats } from './throughputweekly';

// Issue factory: resolved at the given ISO date-time string
const iss = (resolved) => ({ key: 'X', fields: { resolutiondate: resolved } });

describe('throughputWeeklyStats', () => {
  it('empty array → null median/mean, n:0 (T-027 honest-empty, no fabricated 0)', () => {
    expect(throughputWeeklyStats([])).toEqual({ median: null, mean: null, n: 0 });
  });

  it('issues without resolutiondate → null (treated as empty population)', () => {
    const issues = [
      { key: 'A', fields: { resolutiondate: null } },
      { key: 'B', fields: {} },
      { key: 'C', fields: { resolutiondate: undefined } },
    ];
    expect(throughputWeeklyStats(issues)).toEqual({ median: null, mean: null, n: 0 });
  });

  it('issues all in the same ISO week → n:1, median and mean = issue count', () => {
    // 2026-01-05 Mon, 2026-01-06 Tue, 2026-01-07 Wed all in 2026-W02
    const issues = [
      iss('2026-01-05T00:00:00Z'),
      iss('2026-01-06T00:00:00Z'),
      iss('2026-01-07T00:00:00Z'),
    ];
    const r = throughputWeeklyStats(issues);
    expect(r.n).toBe(1);
    expect(r.median).toBe(3);
    expect(r.mean).toBe(3);
  });

  it('issues across two weeks → correct median and mean', () => {
    // W02: 2 issues, W03: 4 issues → median = 3, mean = 3
    const issues = [
      iss('2026-01-05T00:00:00Z'), // W02
      iss('2026-01-06T00:00:00Z'), // W02
      iss('2026-01-12T00:00:00Z'), // W03
      iss('2026-01-13T00:00:00Z'), // W03
      iss('2026-01-14T00:00:00Z'), // W03
      iss('2026-01-15T00:00:00Z'), // W03
    ];
    const r = throughputWeeklyStats(issues);
    expect(r.n).toBe(2);
    expect(r.median).toBe(3); // median of [2, 4] = 3
    expect(r.mean).toBe(3);   // (2+4)/2 = 3
  });

  it('n is the number of distinct ISO weeks, not issue count', () => {
    const issues = [
      iss('2026-01-05T00:00:00Z'), // W02, 1 issue
      iss('2026-01-12T00:00:00Z'), // W03, 1 issue
      iss('2026-01-19T00:00:00Z'), // W04, 1 issue
    ];
    const r = throughputWeeklyStats(issues);
    expect(r.n).toBe(3);
    expect(r.median).toBe(1);
    expect(r.mean).toBe(1);
  });

  it('odd week distribution → correct median (middle value)', () => {
    // W02: 1, W03: 3, W04: 5 → sorted [1,3,5] → median = 3
    const issues = [
      iss('2026-01-05T00:00:00Z'), // W02: 1
      iss('2026-01-12T00:00:00Z'), // W03: 3
      iss('2026-01-13T00:00:00Z'),
      iss('2026-01-14T00:00:00Z'),
      iss('2026-01-19T00:00:00Z'), // W04: 5
      iss('2026-01-20T00:00:00Z'),
      iss('2026-01-21T00:00:00Z'),
      iss('2026-01-22T00:00:00Z'),
      iss('2026-01-23T00:00:00Z'),
    ];
    const r = throughputWeeklyStats(issues);
    expect(r.n).toBe(3);
    expect(r.median).toBe(3); // median of [1, 3, 5]
  });
});
