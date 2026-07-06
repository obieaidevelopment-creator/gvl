import { describe, it, expect } from 'vitest';
import { formatValue } from './format';

describe('formatValue', () => {
  it('abbreviates thousands with k', () => {
    expect(formatValue(1500, { abbreviate: true })).toBe('1.5k');
  });

  it('abbreviates millions with M', () => {
    expect(formatValue(2_300_000, { abbreviate: true })).toBe('2.3M');
  });

  it('trims trailing .0 when abbreviating', () => {
    expect(formatValue(2_000_000, { abbreviate: true })).toBe('2M');
  });

  it('appends % for percent (does not multiply)', () => {
    expect(formatValue(92.3, { percent: true, decimals: 1 })).toBe('92.3%');
  });

  it('prepends prefix and abbreviates', () => {
    expect(formatValue(1500, { prefix: '$', abbreviate: true })).toBe('$1.5k');
  });

  it('rounds to decimals', () => {
    expect(formatValue(3.14159, { decimals: 2 })).toBe('3.14');
  });

  it('returns em-dash for Infinity', () => {
    expect(formatValue(Infinity)).toBe('—');
  });

  it('returns em-dash for NaN', () => {
    expect(formatValue(NaN)).toBe('—');
  });

  it('returns em-dash for -Infinity', () => {
    expect(formatValue(-Infinity)).toBe('—');
  });

  it('appends unit', () => {
    expect(formatValue(5, { unit: 'd' })).toBe('5d');
  });

  it('appends suffix with a space', () => {
    expect(formatValue(10, { suffix: 'issues' })).toBe('10 issues');
  });
});
