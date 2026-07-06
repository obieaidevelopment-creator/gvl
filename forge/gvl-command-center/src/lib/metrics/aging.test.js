import { describe, it, expect } from 'vitest';
import { agingWip } from './aging';

const DAY = 86400000;
const now = Date.parse('2026-02-01T00:00:00Z');
const iss = (daysAgo) => ({ key: 'X', fields: { statuscategorychangedate: new Date(now - daysAgo * DAY).toISOString() } });

describe('agingWip', () => {
  it('buckets in-progress issues by age', () => {
    const issues = [iss(2), iss(10), iss(20), iss(45), { key: 'Y', fields: {} }];
    const r = agingWip(issues, now);
    expect(r).toEqual([
      { bucket: '<7d', count: 1 },
      { bucket: '7–14d', count: 1 },
      { bucket: '14–30d', count: 1 },
      { bucket: '30d+', count: 1 },
    ]);
  });
});
