import { describe, it, expect } from 'vitest';
import {
  SLE_DEFAULT_TARGET, targetFromConfig, sleIntent, percentileTiles, commitmentLabel,
} from './format';

describe('SLE_DEFAULT_TARGET — documented Q-011 placeholder', () => {
  it('is 85% within 14 days', () => {
    expect(SLE_DEFAULT_TARGET).toEqual({ targetDays: 14, targetPct: 85 });
  });
});

describe('targetFromConfig', () => {
  it('defaults to 85% within 14 days when config is empty', () => {
    expect(targetFromConfig({})).toEqual({ targetDays: 14, targetPct: 85 });
    expect(targetFromConfig(undefined)).toEqual({ targetDays: 14, targetPct: 85 });
  });
  it('uses positive config values', () => {
    expect(targetFromConfig({ targetDays: 7, targetPct: 95 })).toEqual({ targetDays: 7, targetPct: 95 });
  });
  it('falls back on non-positive / invalid values', () => {
    expect(targetFromConfig({ targetDays: 0, targetPct: -5 })).toEqual({ targetDays: 14, targetPct: 85 });
  });
});

describe('sleIntent', () => {
  it('maps met→success, breach→danger, null→neutral', () => {
    expect(sleIntent(true)).toBe('success');
    expect(sleIntent(false)).toBe('danger');
    expect(sleIntent(null)).toBe('neutral');
  });
});

describe('percentileTiles', () => {
  it('formats p50/p85/p95 as day values', () => {
    expect(percentileTiles({ p50: 9, p85: 21, p95: 30 }).map((t) => t.value)).toEqual(['9d', '21d', '30d']);
  });
  it('renders a null percentile as em-dash, never 0d (empty-population safety)', () => {
    expect(percentileTiles({ p50: null, p85: null, p95: null }).map((t) => t.value)).toEqual(['—', '—', '—']);
  });
});

describe('commitmentLabel', () => {
  it('states the committed percentile value', () => {
    expect(commitmentLabel({ targetPct: 85, commitmentDays: 21, targetDays: 14 }))
      .toMatch(/85% of completed items finish within 21 days/);
  });
  it('is empty when there is no data', () => {
    expect(commitmentLabel({ commitmentDays: null })).toBe('');
  });
});
