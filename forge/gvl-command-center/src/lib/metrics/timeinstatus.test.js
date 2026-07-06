import { describe, it, expect } from 'vitest';
import { timeInStatus } from './timeinstatus';

const DAY = 86400000;
const t = (iso) => Date.parse(iso);

describe('timeInStatus', () => {
  it('accumulates whole-day durations per status', () => {
    const created = t('2026-01-01T00:00:00Z');
    const end = t('2026-01-11T00:00:00Z'); // 10 days total
    const histories = [
      { created: '2026-01-03T00:00:00Z', items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }] },
      { created: '2026-01-08T00:00:00Z', items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }] },
      { created: '2026-01-04T00:00:00Z', items: [{ field: 'assignee', fromString: 'a', toString: 'b' }] }, // ignored
    ];
    const r = timeInStatus(histories, created, end, 'To Do');
    expect(r).toEqual({ 'To Do': 2, 'In Progress': 5, Done: 3 });
  });
  it('no status changes -> all time in start status', () => {
    const created = t('2026-01-01T00:00:00Z');
    const end = created + 4 * DAY;
    expect(timeInStatus([], created, end, 'Backlog')).toEqual({ Backlog: 4 });
  });
});
