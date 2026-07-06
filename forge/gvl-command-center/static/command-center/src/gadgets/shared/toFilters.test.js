import { describe, it, expect } from 'vitest';
import { toFilters } from './toFilters';

describe('toFilters', () => {
  it('returns undefined when no filter / neither dimension set', () => {
    expect(toFilters(null)).toBeUndefined();
    expect(toFilters({ module: null, dateRange: null })).toBeUndefined();
  });

  it('forwards module only', () => {
    expect(toFilters({ module: 'CVI', dateRange: null })).toEqual({ module: 'CVI' });
  });

  it('forwards dateRange only', () => {
    const dr = { start: '2026-01-01', end: '2026-01-31' };
    expect(toFilters({ module: null, dateRange: dr })).toEqual({ dateRange: dr });
  });

  it('forwards both when both set', () => {
    const dr = { start: '2026-01-01', end: '2026-01-31' };
    expect(toFilters({ module: 'CVI', dateRange: dr })).toEqual({ module: 'CVI', dateRange: dr });
  });
});
