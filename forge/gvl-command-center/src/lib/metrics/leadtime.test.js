import { describe, it, expect } from 'vitest';
import { leadTimeStats } from './leadtime';

const iss = (created, resolved) => ({ key: 'X', fields: { created, resolutiondate: resolved } });

describe('leadTimeStats', () => {
  it('computes median + p85 + n over resolved issues', () => {
    const issues = [
      iss('2026-01-11T00:00:00Z', '2026-01-01T00:00:00Z'), // 10? negative -> dropped (resolved before created)
      iss('2026-01-01T00:00:00Z', '2026-01-06T00:00:00Z'), // 5
      iss('2026-01-01T00:00:00Z', '2026-01-03T00:00:00Z'), // 2
      iss('2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z'), // 10
    ];
    const r = leadTimeStats(issues);
    expect(r.n).toBe(3);          // the negative one is dropped
    expect(r.median).toBe(5);
    expect(r.p85).toBe(10);
  });
  it('empty population -> null median/p85 (no fabricated 0 -> no false band) — T-027', () => {
    // Bug-characterization assertion UPDATED (not weakened): the old assertion encoded the
    // defect (empty -> median:0 -> a confident GREEN band over zero data). n stays the truthful
    // count 0; median/p85 become null so band(null) yields NO band.
    expect(leadTimeStats([])).toEqual({ median: null, p85: null, n: 0 });
  });
});
