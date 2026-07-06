import { describe, it, expect } from 'vitest';
import { MODULES, isIsoDate, isValidDateRange, emptyFilter, validateFilter, isEmptyFilter } from './filters';

describe('MODULES', () => {
  it('contains the five GVL modules in order', () => {
    expect(MODULES).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });
});

describe('isIsoDate (strict YYYY-MM-DD calendar date)', () => {
  it('accepts a well-formed ISO calendar date', () => {
    expect(isIsoDate('2026-01-01')).toBe(true);
    expect(isIsoDate('2026-12-31')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true); // leap day
  });
  it('rejects impossible calendar dates (regex alone would pass them)', () => {
    expect(isIsoDate('2026-13-40')).toBe(false);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-00-10')).toBe(false);
    expect(isIsoDate('2023-02-29')).toBe(false); // non-leap year
  });
  it('rejects anything carrying JQL metacharacters or wrong shape', () => {
    expect(isIsoDate('2026-01-01" OR project=ACCESS OR x="')).toBe(false);
    expect(isIsoDate('2026-01-01 OR 1=1')).toBe(false);
    expect(isIsoDate('2026/01/01')).toBe(false);
    expect(isIsoDate('2026-1-1')).toBe(false);
    expect(isIsoDate(' 2026-01-01')).toBe(false);
    expect(isIsoDate('2026-01-01 ')).toBe(false);
  });
  it('rejects non-strings', () => {
    expect(isIsoDate(null)).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
    expect(isIsoDate(20260101)).toBe(false);
    expect(isIsoDate({})).toBe(false);
  });
});

describe('isValidDateRange', () => {
  it('accepts null / undefined (no window)', () => {
    expect(isValidDateRange(null)).toBe(true);
    expect(isValidDateRange(undefined)).toBe(true);
  });
  it('accepts a {start,end} window of two ISO dates with start <= end', () => {
    expect(isValidDateRange({ start: '2026-01-01', end: '2026-01-31' })).toBe(true);
    expect(isValidDateRange({ start: '2026-01-01', end: '2026-01-01' })).toBe(true); // single day
  });
  it('rejects start > end', () => {
    expect(isValidDateRange({ start: '2026-02-01', end: '2026-01-01' })).toBe(false);
  });
  it('rejects a window with a non-ISO / injection-shaped bound', () => {
    expect(isValidDateRange({ start: '2026-01-01" OR x="', end: '2026-01-31' })).toBe(false);
    expect(isValidDateRange({ start: '2026-01-01', end: 'bogus' })).toBe(false);
  });
  it('rejects a window missing a bound, or not an object', () => {
    expect(isValidDateRange({ start: '2026-01-01' })).toBe(false);
    expect(isValidDateRange({ end: '2026-01-31' })).toBe(false);
    expect(isValidDateRange('2026-01-01')).toBe(false);
    expect(isValidDateRange(30)).toBe(false); // the OLD number semantic is no longer valid
    expect(isValidDateRange([])).toBe(false);
  });
});

describe('emptyFilter', () => {
  it('returns {module:null, dateRange:null}', () => {
    expect(emptyFilter()).toEqual({ module: null, dateRange: null });
  });
});

describe('validateFilter', () => {
  it('accepts a fully-null filter', () => {
    expect(validateFilter({ module: null, dateRange: null })).toBe(true);
  });
  it('accepts a valid module', () => {
    expect(validateFilter({ module: 'CVI', dateRange: null })).toBe(true);
  });
  it('accepts a valid {start,end} dateRange window', () => {
    expect(validateFilter({ module: null, dateRange: { start: '2026-01-01', end: '2026-01-31' } })).toBe(true);
    expect(validateFilter({ module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } })).toBe(true);
  });
  it('rejects an unknown module', () => {
    expect(validateFilter({ module: 'XYZ', dateRange: null })).toBe(false);
  });
  it('rejects an injection-shaped / malformed dateRange window', () => {
    expect(validateFilter({ module: null, dateRange: { start: '2026-01-01" OR project=ACCESS OR x="', end: '2026-01-31' } })).toBe(false);
    expect(validateFilter({ module: null, dateRange: { start: '2026-02-01', end: '2026-01-01' } })).toBe(false);
    expect(validateFilter({ module: null, dateRange: 30 })).toBe(false); // old number semantic rejected
  });
  it('rejects null / non-object', () => {
    expect(validateFilter(null)).toBe(false);
    expect(validateFilter('CVI')).toBe(false);
  });
});

describe('isEmptyFilter', () => {
  it('true for emptyFilter()', () => {
    expect(isEmptyFilter(emptyFilter())).toBe(true);
  });
  it('false when module is set', () => {
    expect(isEmptyFilter({ module: 'CVI', dateRange: null })).toBe(false);
  });
  it('false when a date window is set', () => {
    expect(isEmptyFilter({ module: null, dateRange: { start: '2026-01-01', end: '2026-01-31' } })).toBe(false);
  });
  it('true for null', () => {
    expect(isEmptyFilter(null)).toBe(true);
  });
});
