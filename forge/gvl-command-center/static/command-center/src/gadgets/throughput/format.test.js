import { describe, it, expect } from 'vitest';
import { yearBars, moduleItems } from './format';

describe('throughput/format', () => {
  it('yearBars keeps only years with activity (created or resolved > 0)', () => {
    const bars = yearBars([
      { year: '2023', created: 0, resolved: 0 },
      { year: '2024', created: 10, resolved: 8 },
      { year: '2025', created: 0, resolved: 3 },
    ]);
    expect(bars).toEqual([
      { year: '2024', created: 10, resolved: 8 },
      { year: '2025', created: 0, resolved: 3 },
    ]);
  });

  it('yearBars tolerates an empty/missing series', () => {
    expect(yearBars([])).toEqual([]);
    expect(yearBars(null)).toEqual([]);
  });

  it('yearBars: null count preserved (not coerced to 0) when other count is positive', () => {
    const bars = yearBars([{ year: '2024', created: null, resolved: 5 }]);
    expect(bars).toHaveLength(1);
    expect(bars[0]).toEqual({ year: '2024', created: null, resolved: 5 });
  });

  it('yearBars: real 0 preserved when other count is positive', () => {
    const bars = yearBars([{ year: '2024', created: 0, resolved: 5 }]);
    expect(bars[0]).toEqual({ year: '2024', created: 0, resolved: 5 });
  });

  it('moduleItems renders done/total story points per module, dropping empty modules', () => {
    const items = moduleItems([
      { module: 'CVI', sp: 20, done: 12 },
      { module: 'MVL', sp: 0, done: 0 },
      { module: 'PTF', sp: 8, done: 8 },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ key: 'CVI', primary: 'CVI', secondary: '12 / 20 pts done' });
    expect(items[1]).toMatchObject({ key: 'PTF', secondary: '8 / 8 pts done' });
  });

  it('moduleItems: null done renders "—" (not "0")', () => {
    const items = moduleItems([{ module: 'CVI', sp: 20, done: null }]);
    expect(items).toHaveLength(1);
    expect(items[0].secondary).toBe('— / 20 pts done');
  });

  it('moduleItems: real done=0 renders "0" (not "—")', () => {
    const items = moduleItems([{ module: 'CVI', sp: 20, done: 0 }]);
    expect(items[0].secondary).toBe('0 / 20 pts done');
  });
});
