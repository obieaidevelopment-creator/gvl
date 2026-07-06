import { describe, it, expect } from 'vitest';
import { bucketWindows, todayIso, shiftIso, monthsAgoIso } from './series';

// T-041 P2b Stage 1 — pure time-bucketing helper. No @forge/* imports.
// Splits an ISO [start,end] range into consecutive, non-overlapping week/month windows,
// each an ISO {label,start,end}. Empty/invalid/start>end → [].

describe('bucketWindows — invalid / empty input → []', () => {
  it('undefined arg → [] (arg is defaulted, does not throw)', () => {
    expect(bucketWindows()).toEqual([]);
  });
  it('empty object → []', () => {
    expect(bucketWindows({})).toEqual([]);
  });
  it('non-ISO start → []', () => {
    expect(bucketWindows({ start: 'not-a-date', end: '2026-01-31', interval: 'week' })).toEqual([]);
  });
  it('non-ISO end → []', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-13-40', interval: 'week' })).toEqual([]);
  });
  it('start > end → []', () => {
    expect(bucketWindows({ start: '2026-02-01', end: '2026-01-01', interval: 'week' })).toEqual([]);
  });
  it('missing interval → []', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-01-31' })).toEqual([]);
  });
  it('unknown interval → []', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-01-31', interval: 'fortnight' })).toEqual([]);
  });
});

describe('bucketWindows — week interval', () => {
  it('two full weeks: 01-01..01-14 → W1[01-01,01-07], W2[08,14]', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-01-14', interval: 'week' })).toEqual([
      { label: 'W1', start: '2026-01-01', end: '2026-01-07' },
      { label: 'W2', start: '2026-01-08', end: '2026-01-14' },
    ]);
  });

  it('partial trailing week is capped at end (01-01..01-10)', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-01-10', interval: 'week' })).toEqual([
      { label: 'W1', start: '2026-01-01', end: '2026-01-07' },
      { label: 'W2', start: '2026-01-08', end: '2026-01-10' },
    ]);
  });

  it('single day (start === end) → one W1 window [start,start]', () => {
    expect(bucketWindows({ start: '2026-01-05', end: '2026-01-05', interval: 'week' })).toEqual([
      { label: 'W1', start: '2026-01-05', end: '2026-01-05' },
    ]);
  });

  it('10-week window yields exactly 10 consecutively-labelled windows (mockup archetype)', () => {
    // 70 days: 2026-01-01 .. 2026-03-11 inclusive.
    const out = bucketWindows({ start: '2026-01-01', end: '2026-03-11', interval: 'week' });
    expect(out).toHaveLength(10);
    expect(out.map((w) => w.label)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10']);
  });

  it('windows are consecutive, non-overlapping, and cover the whole range', () => {
    const start = '2026-01-01';
    const end = '2026-02-28';
    const out = bucketWindows({ start, end, interval: 'week' });
    expect(out[0].start).toBe(start);
    expect(out[out.length - 1].end).toBe(end);
    for (let i = 1; i < out.length; i += 1) {
      // each window starts exactly one day after the previous ended (no gap, no overlap)
      const prevEnd = new Date(`${out[i - 1].end}T00:00:00Z`);
      const expectedStart = new Date(prevEnd.getTime() + 86400000).toISOString().slice(0, 10);
      expect(out[i].start).toBe(expectedStart);
    }
  });
});

describe('bucketWindows — month interval (calendar months, MMM labels)', () => {
  it('three full calendar months → Jan/Feb/Mar with month-end boundaries', () => {
    expect(bucketWindows({ start: '2026-01-01', end: '2026-03-31', interval: 'month' })).toEqual([
      { label: 'Jan', start: '2026-01-01', end: '2026-01-31' },
      { label: 'Feb', start: '2026-02-01', end: '2026-02-28' },
      { label: 'Mar', start: '2026-03-01', end: '2026-03-31' },
    ]);
  });

  it('partial leading/trailing months are capped at range bounds', () => {
    expect(bucketWindows({ start: '2026-01-15', end: '2026-02-10', interval: 'month' })).toEqual([
      { label: 'Jan', start: '2026-01-15', end: '2026-01-31' },
      { label: 'Feb', start: '2026-02-01', end: '2026-02-10' },
    ]);
  });

  it('year rollover: Dec 2025 → Jan 2026', () => {
    expect(bucketWindows({ start: '2025-12-01', end: '2026-01-31', interval: 'month' })).toEqual([
      { label: 'Dec', start: '2025-12-01', end: '2025-12-31' },
      { label: 'Jan', start: '2026-01-01', end: '2026-01-31' },
    ]);
  });
});

// T-042 P1b — the rolling-window ISO helpers (additive; NOT a JQL composer — they only produce
// ISO strings fed back into bucketWindows, which is itself the injection GUARD #1). shiftIso is
// deterministic; todayIso reads the clock so we assert its shape + round-trip, not a fixed value.
describe('todayIso — UTC today as strict ISO', () => {
  it('returns a strict ISO date (passes the isIsoDate injection guard)', () => {
    const t = todayIso();
    expect(t).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Round-trips through the SAME UTC serialiser bucketWindows uses (self-consistent bounds).
    expect(shiftIso(t, 0)).toBe(t);
  });
});

describe('shiftIso — deterministic UTC day arithmetic', () => {
  it('the 10-week rolling archetype: 69 days back from 2026-03-11 → 2026-01-01', () => {
    expect(shiftIso('2026-03-11', -69)).toBe('2026-01-01');
  });
  it('forward within a month: +6 days → 2026-01-07', () => {
    expect(shiftIso('2026-01-01', 6)).toBe('2026-01-07');
  });
  it('month rollover forward: 2026-01-31 +1 → 2026-02-01', () => {
    expect(shiftIso('2026-01-31', 1)).toBe('2026-02-01');
  });
  it('month rollover backward: 2026-03-01 -1 → 2026-02-28', () => {
    expect(shiftIso('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('non-ISO input → null (fail-closed: bucketWindows then yields [])', () => {
    expect(shiftIso('not-a-date', -1)).toBeNull();
  });
  it('non-integer day count → null (fail-closed)', () => {
    expect(shiftIso('2026-01-01', 1.5)).toBeNull();
  });
});

describe('rolling composition — shiftIso + todayIso feed bucketWindows to N windows', () => {
  it('69-days-back .. today at week interval yields exactly 10 windows', () => {
    const end = todayIso();
    const start = shiftIso(end, -(10 * 7 - 1));
    const out = bucketWindows({ start, end, interval: 'week' });
    expect(out).toHaveLength(10);
    expect(out[out.length - 1].end).toBe(end);
  });
});

// monthsAgoIso anchors the rolling-N MONTH window to a CALENDAR boundary (first of the month N
// months back), so bucketWindows yields EXACTLY N calendar months (trailing month = "so far").
// A fixed-31-day step would overshoot and prepend a 1-2 day partial mislabelled as a whole month.
describe('monthsAgoIso — calendar-anchored month offset', () => {
  it('9 months before 2026-07 → first of 2025-10', () => {
    expect(monthsAgoIso('2026-07-05', 9)).toBe('2025-10-01');
  });
  it('0 months → first of the same month', () => {
    expect(monthsAgoIso('2026-07-05', 0)).toBe('2026-07-01');
  });
  it('year rollover: 1 month before 2026-01 → first of 2025-12', () => {
    expect(monthsAgoIso('2026-01-10', 1)).toBe('2025-12-01');
  });
  it('non-ISO / non-integer → null (fail-closed)', () => {
    expect(monthsAgoIso('nope', 1)).toBeNull();
    expect(monthsAgoIso('2026-07-05', 1.5)).toBeNull();
  });
  it('composes to EXACTLY N calendar months (no off-by-one leading partial)', () => {
    const end = '2026-07-05';
    const out = bucketWindows({ start: monthsAgoIso(end, 9), end, interval: 'month' });
    expect(out).toHaveLength(10);
    expect(out[0].label).toBe('Oct');
    expect(out[out.length - 1]).toEqual({ label: 'Jul', start: '2026-07-01', end: '2026-07-05' });
  });
});
