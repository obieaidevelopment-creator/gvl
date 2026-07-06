import { describe, it, expect } from 'vitest';
import {
  cycleTimeDays, cycleTimeHistory, percentile, attainment,
} from './cycletime';

const iss = (created, resolutiondate) => ({ key: 'X', fields: { created, resolutiondate } });

describe('cycleTimeDays — per-issue completion interval (resolved − created)', () => {
  it('returns whole days between created and resolutiondate', () => {
    expect(cycleTimeDays(iss('2026-01-01T00:00:00Z', '2026-01-06T00:00:00Z'))).toBe(5);
  });
  it('returns null when the issue is not resolved (no resolutiondate) — never a false 0', () => {
    expect(cycleTimeDays(iss('2026-01-01T00:00:00Z', null))).toBeNull();
    expect(cycleTimeDays(iss('2026-01-01T00:00:00Z', undefined))).toBeNull();
  });
  it('returns null when created is missing', () => {
    expect(cycleTimeDays(iss(null, '2026-01-06T00:00:00Z'))).toBeNull();
  });
  it('returns null for a negative interval (resolved before created — data error)', () => {
    expect(cycleTimeDays(iss('2026-01-11T00:00:00Z', '2026-01-01T00:00:00Z'))).toBeNull();
  });
  it('returns 0 for a same-day completion (a real value, not dropped)', () => {
    expect(cycleTimeDays(iss('2026-01-01T00:00:00Z', '2026-01-01T06:00:00Z'))).toBe(0);
  });
  it('tolerates a missing/empty issue object', () => {
    expect(cycleTimeDays(undefined)).toBeNull();
    expect(cycleTimeDays({})).toBeNull();
  });
});

describe('cycleTimeHistory — reusable sorted sample over a population', () => {
  it('maps issues to a sorted-ascending array, dropping un-computable ones', () => {
    const issues = [
      iss('2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z'), // 10
      iss('2026-01-01T00:00:00Z', '2026-01-03T00:00:00Z'), // 2
      iss('2026-01-01T00:00:00Z', null),                   // dropped (unresolved)
      iss('2026-01-01T00:00:00Z', '2026-01-06T00:00:00Z'), // 5
      iss('2026-01-11T00:00:00Z', '2026-01-01T00:00:00Z'), // dropped (negative)
    ];
    expect(cycleTimeHistory(issues)).toEqual([2, 5, 10]);
  });
  it('empty population → empty array (no false data)', () => {
    expect(cycleTimeHistory([])).toEqual([]);
    expect(cycleTimeHistory(undefined)).toEqual([]);
  });
});

describe('percentile — nearest-rank, general numeric sample', () => {
  it('empty sample → null (NO false 0) — the T-027 trap', () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile(undefined, 0.85)).toBeNull();
  });
  it('single item → that item for any percentile', () => {
    expect(percentile([7], 0.5)).toBe(7);
    expect(percentile([7], 0.85)).toBe(7);
    expect(percentile([7], 0.95)).toBe(7);
  });
  it('odd count median = the middle value (nearest-rank)', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
  });
  it('even count median = nearest-rank (rank ceil(0.5*n)), NOT the interpolated mid', () => {
    // nearest-rank: ceil(0.5*4)=2 → index 1 → 2 (documented: no interpolation, so 2 not 2.5)
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2);
  });
  it('p85 over 4 sorted values → rank ceil(0.85*4)=4 → max', () => {
    expect(percentile([2, 5, 10, 20], 0.85)).toBe(20);
  });
  it('p95 over a small sample → the max', () => {
    expect(percentile([1, 2, 3], 0.95)).toBe(3);
  });
  it('p<=0 → min, p>=1 → max', () => {
    expect(percentile([4, 1, 9, 3], 0)).toBe(1);
    expect(percentile([4, 1, 9, 3], 1)).toBe(9);
  });
  it('sorts unsorted input internally (general reuse — e.g. Monte Carlo samples)', () => {
    expect(percentile([10, 2, 5], 0.5)).toBe(5);
  });
  it('percentiles are monotonic non-decreasing in p', () => {
    const s = [1, 3, 4, 7, 9, 12, 15, 18, 21, 30];
    const p50 = percentile(s, 0.5); const p85 = percentile(s, 0.85); const p95 = percentile(s, 0.95);
    expect(p50).toBeLessThanOrEqual(p85);
    expect(p85).toBeLessThanOrEqual(p95);
  });
});

describe('attainment — fraction of sample at or below a threshold', () => {
  it('empty sample → null (NO false 0)', () => {
    expect(attainment([], 14)).toBeNull();
    expect(attainment(undefined, 14)).toBeNull();
  });
  it('counts values <= threshold (inclusive) / n', () => {
    expect(attainment([5, 10, 20], 14)).toBeCloseTo(2 / 3, 10);
    expect(attainment([5, 10, 14], 14)).toBe(1); // boundary is inclusive
  });
  it('all above threshold → 0 (a real value when the sample is non-empty)', () => {
    expect(attainment([20, 30], 14)).toBe(0);
  });
});
