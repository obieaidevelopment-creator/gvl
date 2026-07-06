import { describe, it, expect } from 'vitest';
import { median, days, pct, ratioPct, clampPct } from './util';

describe('util', () => {
  it('median of odd and even counts, and empty', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
  it('days between ISO dates', () => {
    expect(days('2026-01-11T00:00:00.000Z', '2026-01-01T00:00:00.000Z')).toBe(10);
  });
  it('pct guards divide-by-zero', () => {
    expect(pct(1, 4)).toBe(25);
    expect(pct(1, 0)).toBe(0);
  });
  it('ratioPct returns integer percent, or null for an empty denominator (no false 0% — T-027)', () => {
    expect(ratioPct(3, 4)).toBe(75);
    expect(ratioPct(1, 2)).toBe(50);
    // Empty population (denominator 0): null, NOT 0 — a fabricated 0% would band RED over no data.
    expect(ratioPct(0, 0)).toBe(null);
    expect(ratioPct(5, 0)).toBe(null);
  });
  it('clampPct clamps and guards non-finite', () => {
    expect(clampPct(150)).toBe(100);
    expect(clampPct(-5)).toBe(0);
    expect(clampPct(NaN)).toBe(0);
  });
});
