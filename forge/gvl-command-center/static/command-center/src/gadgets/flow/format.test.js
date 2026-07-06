import { describe, it, expect } from 'vitest';
import { statusTiles, agingBars, stalledCount } from './format';

describe('flow/format', () => {
  it('statusTiles maps the status distribution to intent-coloured tiles', () => {
    const tiles = statusTiles([
      { name: 'To Do', value: 4 }, { name: 'In Progress', value: 7 }, { name: 'Done', value: 20 },
    ]);
    expect(tiles).toEqual([
      { value: '4', label: 'To Do', intent: 'neutral' },
      { value: '7', label: 'In Progress', intent: 'warning' },
      { value: '20', label: 'Done', intent: 'success' },
    ]);
  });

  it('statusTiles: null value renders "—" (not "0")', () => {
    const tiles = statusTiles([{ name: 'In Progress', value: null }]);
    expect(tiles[0].value).toBe('—');
    // category intent is kept (status colour, not a count band)
    expect(tiles[0].intent).toBe('warning');
  });

  it('statusTiles: real 0 renders "0" (not "—")', () => {
    const tiles = statusTiles([{ name: 'Done', value: 0 }]);
    expect(tiles[0].value).toBe('0');
    expect(tiles[0].intent).toBe('success');
  });

  it('agingBars keeps the canonical bucket order and includes zero counts', () => {
    const bars = agingBars([
      { bucket: '30d+', count: 1 }, { bucket: '<7d', count: 5 },
      { bucket: '7–14d', count: 0 }, { bucket: '14–30d', count: 2 },
    ]);
    expect(bars.map((b) => b.bucket)).toEqual(['<7d', '7–14d', '14–30d', '30d+']);
    expect(bars[0]).toEqual({ bucket: '<7d', count: 5 });
  });

  it('stalledCount returns the 30d+ bucket count (0 when absent/empty)', () => {
    expect(stalledCount([{ bucket: '30d+', count: 3 }])).toBe(3);
    expect(stalledCount([{ bucket: '<7d', count: 9 }])).toBe(0);
    expect(stalledCount([])).toBe(0);
    expect(stalledCount(null)).toBe(0);
  });
});
