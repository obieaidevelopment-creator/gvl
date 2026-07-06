import { describe, it, expect } from 'vitest';
import { defectBars, approvalTiles, bandIntent } from './format';

describe('quality/format', () => {
  it('bandIntent maps registry bands to design-system intents', () => {
    expect(bandIntent('good')).toBe('success');
    expect(bandIntent('bad')).toBe('danger');
    expect(bandIntent(undefined)).toBe('neutral');
  });

  it('defectBars maps defect %/module, dropping modules with no issues', () => {
    const bars = defectBars([
      { module: 'CVI', bugs: 3, total: 30, pct: 10 },
      { module: 'MVL', bugs: 0, total: 0, pct: 0 },
      { module: 'PTF', bugs: 1, total: 20, pct: 5 },
    ]);
    expect(bars).toEqual([
      { module: 'CVI', pct: 10 },
      { module: 'PTF', pct: 5 },
    ]);
  });

  it('defectBars: null total drops the module; null pct drops the module', () => {
    const bars = defectBars([
      { module: 'CVI', total: null, pct: null },
      { module: 'MVL', total: 20, pct: null },   // pct null → skip (no fabricated 0 bar)
      { module: 'PTF', total: 20, pct: 5 },
    ]);
    expect(bars).toEqual([{ module: 'PTF', pct: 5 }]);
  });

  it('defectBars: real pct=0 with total>0 is included (not dropped)', () => {
    const bars = defectBars([{ module: 'CVI', total: 20, pct: 0 }]);
    expect(bars).toEqual([{ module: 'CVI', pct: 0 }]);
  });

  it('approvalTiles derives Yes / No / Human-Validated tiles', () => {
    const tiles = approvalTiles({ yes: 50, no: 10, humanValidated: 8 });
    expect(tiles.map((t) => [t.value, t.label])).toEqual([
      ['50', 'Approved'], ['10', 'Rejected'], ['8', 'Human-validated'],
    ]);
    expect(approvalTiles(null)[0].value).toBe('0');
  });

  it('approvalTiles: null field (failed count read) renders "—"', () => {
    const tiles = approvalTiles({ yes: null, no: 5, humanValidated: null });
    expect(tiles[0].value).toBe('—');
    expect(tiles[1].value).toBe('5');
    expect(tiles[2].value).toBe('—');
  });

  it('approvalTiles: real 0 renders "0" (not "—")', () => {
    const tiles = approvalTiles({ yes: 0, no: 0, humanValidated: 0 });
    expect(tiles.map((t) => t.value)).toEqual(['0', '0', '0']);
  });
});
