import { describe, it, expect } from 'vitest';
import { toRechartsData, toBarData } from './format';

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

describe('toRechartsData', () => {
  it('filters to last 30 days, excluding older points', () => {
    const points = [
      { date: daysAgo(45), value: 70 },
      { date: daysAgo(20), value: 80 },
      { date: daysAgo(1),  value: 90 },
    ];
    const result = toRechartsData(points, 30);
    expect(result).toHaveLength(2);
    expect(result[0].value).toBe(80);
    expect(result[1].value).toBe(90);
  });

  it('filters to last 60 days', () => {
    const points = [
      { date: daysAgo(70), value: 60 },
      { date: daysAgo(50), value: 70 },
      { date: daysAgo(10), value: 90 },
    ];
    const result = toRechartsData(points, 60);
    expect(result).toHaveLength(2);
  });

  it('empty input → empty output', () => {
    expect(toRechartsData([], 30)).toEqual([]);
    expect(toRechartsData(null, 30)).toEqual([]);
  });

  it('all points within range → all returned', () => {
    const points = [
      { date: daysAgo(5), value: 80 },
      { date: daysAgo(2), value: 85 },
    ];
    expect(toRechartsData(points, 30)).toHaveLength(2);
  });
});

describe('toBarData', () => {
  it('maps all 4 buckets with normalised labels in order', () => {
    const input = [
      { bucket: '<7d',   count: 5 },
      { bucket: '7–14d', count: 3 },
      { bucket: '14–30d', count: 1 },
      { bucket: '30d+',  count: 0 },
    ];
    const result = toBarData(input);
    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({ bucket: '< 7d',  count: 5 });
    expect(result[1]).toEqual({ bucket: '7–14d', count: 3 });
    expect(result[2]).toEqual({ bucket: '14–30d', count: 1 });
    expect(result[3]).toEqual({ bucket: '30d+',  count: 0 });
  });

  it('zero counts are included', () => {
    const input = [
      { bucket: '<7d', count: 0 }, { bucket: '7–14d', count: 0 },
      { bucket: '14–30d', count: 0 }, { bucket: '30d+', count: 0 },
    ];
    expect(toBarData(input)).toHaveLength(4);
  });

  it('unknown bucket keys are ignored', () => {
    const input = [
      { bucket: '<7d', count: 5 },
      { bucket: 'unknown-bucket', count: 99 },
    ];
    const result = toBarData(input);
    expect(result).toHaveLength(1);
    expect(result[0].bucket).toBe('< 7d');
  });

  it('empty input → empty array', () => {
    expect(toBarData([])).toEqual([]);
    expect(toBarData(null)).toEqual([]);
  });
});
