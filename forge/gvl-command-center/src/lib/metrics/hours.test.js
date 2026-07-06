import { describe, it, expect } from 'vitest';
import { hoursByPerson } from './hours';

const iss = (name, secs) => ({ key: 'X', fields: { assignee: name ? { displayName: name } : null, timespent: secs } });

describe('hoursByPerson', () => {
  it('splits dev vs qa hours per person and totals', () => {
    const tech = [iss('Ana', 3600 * 4), iss('Ben', 3600 * 2)];
    const qa = [iss('Ana', 3600 * 1), iss(null, 3600 * 3)];
    const r = hoursByPerson(tech, qa);
    expect(r.devTotal).toBe(6);
    expect(r.qaTotal).toBe(4);
    expect(r.byPerson[0]).toEqual({ name: 'Ana', dev: 4, qa: 1 }); // highest total
    expect(r.byPerson.find((p) => p.name === 'Unassigned')).toEqual({ name: 'Unassigned', dev: 0, qa: 3 });
  });
});
