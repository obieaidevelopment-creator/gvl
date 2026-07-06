import { describe, it, expect } from 'vitest';
import {
  classifyDeliveryBand,
  aggregateDeliveryHealth,
  computePriorWindow,
  attentionNeeded,
  ringStops,
} from './devManagerHelpers';

describe('classifyDeliveryBand', () => {
  it('maps the backend "good" band to on-track', () => {
    expect(classifyDeliveryBand('good')).toBe('on-track');
  });
  it('maps the backend "amber" band to at-risk', () => {
    expect(classifyDeliveryBand('amber')).toBe('at-risk');
  });
  it('maps the backend "bad" band to behind', () => {
    expect(classifyDeliveryBand('bad')).toBe('behind');
  });
  it('maps a null/unknown band to null (no fabricated status)', () => {
    expect(classifyDeliveryBand(null)).toBeNull();
    expect(classifyDeliveryBand(undefined)).toBeNull();
    expect(classifyDeliveryBand('weird')).toBeNull();
  });
});

describe('aggregateDeliveryHealth', () => {
  it('tallies per-module bands into RAG counts + a total of banded modules', () => {
    const results = [
      { module: 'CVI', band: 'good' },
      { module: 'EIA', band: 'good' },
      { module: 'MVL', band: 'amber' },
      { module: 'PTF', band: 'amber' },
      { module: 'VFD', band: 'bad' },
    ];
    expect(aggregateDeliveryHealth(results)).toEqual({
      onTrack: 2, atRisk: 2, behind: 1, noData: 0, total: 5,
    });
  });

  it('counts a null band as noData and excludes it from the total', () => {
    const results = [
      { module: 'CVI', band: 'good' },
      { module: 'EIA', band: null },
    ];
    expect(aggregateDeliveryHealth(results)).toEqual({
      onTrack: 1, atRisk: 0, behind: 0, noData: 1, total: 1,
    });
  });

  it('returns all-zero for an empty/missing result set (honest empty, not fabricated)', () => {
    expect(aggregateDeliveryHealth([])).toEqual({ onTrack: 0, atRisk: 0, behind: 0, noData: 0, total: 0 });
    expect(aggregateDeliveryHealth(undefined)).toEqual({ onTrack: 0, atRisk: 0, behind: 0, noData: 0, total: 0 });
  });
});

describe('ringStops', () => {
  it('computes the two conic-gradient breakpoints (on-track end, at-risk end) from RAG counts', () => {
    // 2 onTrack / 2 atRisk / 1 behind of 5 -> 40% / 80% / (100% implied)
    expect(ringStops({ onTrack: 2, atRisk: 2, behind: 1, total: 5 })).toEqual({
      onTrackEndPct: 40, atRiskEndPct: 80,
    });
  });

  it('returns null when there is no banded data (avoids a fabricated ring)', () => {
    expect(ringStops({ onTrack: 0, atRisk: 0, behind: 0, total: 0 })).toBeNull();
    expect(ringStops(null)).toBeNull();
  });

  it('handles an all-on-track set (100/100)', () => {
    expect(ringStops({ onTrack: 5, atRisk: 0, behind: 0, total: 5 })).toEqual({
      onTrackEndPct: 100, atRiskEndPct: 100,
    });
  });
});

describe('computePriorWindow', () => {
  it('returns the immediately-preceding window of the same length', () => {
    // 2026-06-22 .. 2026-07-05 is 14 days inclusive
    expect(computePriorWindow({ start: '2026-06-22', end: '2026-07-05' })).toEqual({
      start: '2026-06-08', end: '2026-06-21',
    });
  });

  it('handles a single-day window', () => {
    expect(computePriorWindow({ start: '2026-07-05', end: '2026-07-05' })).toEqual({
      start: '2026-07-04', end: '2026-07-04',
    });
  });

  it('returns null when there is no date range (unwindowed / "all time")', () => {
    expect(computePriorWindow(null)).toBeNull();
    expect(computePriorWindow(undefined)).toBeNull();
  });

  it('returns null for a malformed range rather than computing garbage', () => {
    expect(computePriorWindow({ start: 'not-a-date', end: '2026-07-05' })).toBeNull();
    expect(computePriorWindow({ start: '2026-07-05', end: '2026-06-01' })).toBeNull();
  });
});

describe('attentionNeeded', () => {
  const DATA = {
    ok: true,
    totalFlagged: 3,
    scenarioCounts: { S1: 1, S2: 0, S3: 1, S4: 0, S5: 0, S6: 1 },
    items: [
      { key: 'UGVL-1', scenarios: ['S1'], module: 'CVI' },
      { key: 'UGVL-2', scenarios: ['S3'], module: 'EIA' },
      { key: 'UGVL-3', scenarios: ['S6'], module: 'CVI' },
    ],
  };

  it('uses the precomputed org-wide total + scenario breakdown when no module is selected', () => {
    const result = attentionNeeded(DATA, null);
    expect(result.noData).toBe(false);
    expect(result.count).toBe(3);
    expect(result.breakdown).toEqual([
      { code: 'S1', label: 'Orphaned (unassigned, stale)', count: 1 },
      { code: 'S3', label: 'Aged open bug', count: 1 },
      { code: 'S6', label: 'Stale aging WIP', count: 1 },
    ]);
  });

  it('recomputes the count + breakdown from the item list when a module is selected', () => {
    const result = attentionNeeded(DATA, 'CVI');
    expect(result.count).toBe(2);
    expect(result.breakdown).toEqual([
      { code: 'S1', label: 'Orphaned (unassigned, stale)', count: 1 },
      { code: 'S6', label: 'Stale aging WIP', count: 1 },
    ]);
  });

  it('returns a genuine zero (not no-data) for a module with no flagged items', () => {
    const result = attentionNeeded(DATA, 'PTF');
    expect(result.noData).toBe(false);
    expect(result.count).toBe(0);
    expect(result.breakdown).toEqual([]);
  });

  it('signals no-data (never a fabricated 0) for a degraded snapshot', () => {
    const result = attentionNeeded({ degraded: true, items: [], scenarioCounts: {}, totalFlagged: null }, null);
    expect(result.noData).toBe(true);
    expect(result.count).toBeNull();
  });

  it('signals no-data for an absent payload', () => {
    expect(attentionNeeded(null, null)).toEqual({ count: null, breakdown: [], noData: true });
  });
});
