import { describe, it, expect } from 'vitest';
import { riceScore } from './rice';

describe('riceScore', () => {
  it('computes (R*I*C%)/E rounded to 1dp', () => {
    // (1000 * 2 * 0.8) / 4 = 400
    expect(riceScore({ reach: 1000, impact: 2, confidence: 80, effort: 4 })).toEqual({ calculated: 400, effective: 400 });
  });
  it('override takes precedence for effective', () => {
    expect(riceScore({ reach: 1000, impact: 2, confidence: 80, effort: 4, override: 999 }))
      .toEqual({ calculated: 400, effective: 999 });
  });
  it('effort<=0 -> calculated null, effective null unless overridden', () => {
    expect(riceScore({ reach: 10, impact: 1, confidence: 100, effort: 0 })).toEqual({ calculated: null, effective: null });
    expect(riceScore({ reach: 10, impact: 1, confidence: 100, effort: 0, override: 5 })).toEqual({ calculated: null, effective: 5 });
  });
  it('non-finite input -> calculated null', () => {
    expect(riceScore({ reach: NaN, impact: 1, confidence: 100, effort: 2 }).calculated).toBe(null);
  });
});
