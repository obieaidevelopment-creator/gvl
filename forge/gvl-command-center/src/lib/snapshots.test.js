import { describe, it, expect } from 'vitest';
import { appendReading, getSeries, DEFAULT_MAX_POINTS } from './snapshots';

describe('appendReading', () => {
  it('appends a metric into an empty store', () => {
    const next = appendReading({}, { 'soc2-coverage': 80 }, '2026-06-01');
    expect(next).toEqual({ 'soc2-coverage': [{ date: '2026-06-01', value: 80 }] });
  });

  it('appends multiple metrics from one reading', () => {
    const next = appendReading({}, { a: 1, b: 2 }, '2026-06-01');
    expect(next.a).toEqual([{ date: '2026-06-01', value: 1 }]);
    expect(next.b).toEqual([{ date: '2026-06-01', value: 2 }]);
  });

  it('appends successive days in chronological order', () => {
    let s = appendReading({}, { a: 1 }, '2026-06-01');
    s = appendReading(s, { a: 2 }, '2026-06-02');
    s = appendReading(s, { a: 3 }, '2026-06-03');
    expect(s.a).toEqual([
      { date: '2026-06-01', value: 1 },
      { date: '2026-06-02', value: 2 },
      { date: '2026-06-03', value: 3 },
    ]);
  });

  it('replaces a same-date point (idempotent same-day re-run)', () => {
    let s = appendReading({}, { a: 1 }, '2026-06-01');
    s = appendReading(s, { a: 99 }, '2026-06-01');
    expect(s.a).toEqual([{ date: '2026-06-01', value: 99 }]);
  });

  it('trims each series to the most recent maxPoints (default)', () => {
    let s = {};
    for (let d = 1; d <= DEFAULT_MAX_POINTS + 5; d += 1) {
      s = appendReading(s, { a: d }, `day-${String(d).padStart(3, '0')}`);
    }
    expect(s.a).toHaveLength(DEFAULT_MAX_POINTS);
    expect(s.a[0].value).toBe(6); // first 5 dropped
    expect(s.a[s.a.length - 1].value).toBe(DEFAULT_MAX_POINTS + 5);
  });

  it('respects a custom maxPoints', () => {
    let s = appendReading({}, { a: 1 }, '2026-06-01', 2);
    s = appendReading(s, { a: 2 }, '2026-06-02', 2);
    s = appendReading(s, { a: 3 }, '2026-06-03', 2);
    expect(s.a).toEqual([
      { date: '2026-06-02', value: 2 },
      { date: '2026-06-03', value: 3 },
    ]);
  });

  it('skips non-number / non-finite values and leaves prior points intact', () => {
    const store = { a: [{ date: '2026-06-01', value: 10 }] };
    const next = appendReading(
      store,
      { a: NaN, b: Infinity, c: null, d: undefined, e: '5', f: {} },
      '2026-06-02',
    );
    expect(next.a).toEqual([{ date: '2026-06-01', value: 10 }]); // unchanged, no new point
    expect(next.b).toBeUndefined();
    expect(next.c).toBeUndefined();
    expect(next.d).toBeUndefined();
    expect(next.e).toBeUndefined();
    expect(next.f).toBeUndefined();
  });

  it('keeps a legitimate zero value', () => {
    const next = appendReading({}, { a: 0 }, '2026-06-01');
    expect(next.a).toEqual([{ date: '2026-06-01', value: 0 }]);
  });

  it('does not mutate the input store or its arrays', () => {
    const store = { a: [{ date: '2026-06-01', value: 1 }] };
    const next = appendReading(store, { a: 2 }, '2026-06-02');
    expect(store.a).toEqual([{ date: '2026-06-01', value: 1 }]); // original untouched
    expect(next).not.toBe(store);
    expect(next.a).not.toBe(store.a);
  });
});

describe('getSeries', () => {
  it('returns [] for an absent metric (and a null/empty store)', () => {
    expect(getSeries({}, 'a')).toEqual([]);
    expect(getSeries(null, 'a')).toEqual([]);
  });
  it('returns a copy, not the stored reference', () => {
    const store = { a: [{ date: '2026-06-01', value: 1 }] };
    const out = getSeries(store, 'a');
    expect(out).toEqual([{ date: '2026-06-01', value: 1 }]);
    expect(out).not.toBe(store.a);
  });
});
