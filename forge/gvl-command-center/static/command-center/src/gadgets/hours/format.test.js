import { describe, it, expect } from 'vitest';
import { teamTiles, personBars, totalHours } from './format';

describe('hours/format', () => {
  it('totalHours sums Dev + QA for the KPI hero', () => {
    expect(totalHours({ devTotal: 120, qaTotal: 40, byPerson: [] })).toBe(160);
  });

  it('totalHours is null-honouring — absent totals yield null (rendered "—"), a genuine 0 stays 0', () => {
    expect(totalHours({})).toBeNull();
    expect(totalHours(null)).toBeNull();
    expect(totalHours({ devTotal: 120 })).toBeNull(); // qaTotal missing → unknown, not a fabricated sum
    expect(totalHours({ devTotal: 0, qaTotal: 0 })).toBe(0);
  });

  it('teamTiles derives the Dev / QA stat tiles (Total is promoted to the hero)', () => {
    const tiles = teamTiles({ devTotal: 120, qaTotal: 40, byPerson: [] });
    expect(tiles).toEqual([
      { value: '120h', label: 'Dev hours' },
      { value: '40h', label: 'QA hours' },
    ]);
  });

  it('teamTiles is null-honouring on a missing payload ("—" not a fabricated 0h)', () => {
    const tiles = teamTiles({});
    expect(tiles).toHaveLength(2);
    expect(tiles[0].value).toBe('—');
    expect(tiles[1].value).toBe('—');
    // a genuine 0 still renders 0h
    expect(teamTiles({ devTotal: 0, qaTotal: 0 })[0].value).toBe('0h');
  });

  it('personBars passes through the per-person dev/qa split', () => {
    const rows = personBars([{ name: 'Alice', dev: 30, qa: 5 }, { name: 'Bob', dev: 10, qa: 20 }]);
    expect(rows).toEqual([{ name: 'Alice', dev: 30, qa: 5 }, { name: 'Bob', dev: 10, qa: 20 }]);
    expect(personBars(null)).toEqual([]);
  });
});
