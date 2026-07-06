import { describe, it, expect } from 'vitest';
import { deliveryConfidence } from './confidence';

describe('deliveryConfidence', () => {
  it('all-good signals -> high', () => {
    const r = deliveryConfidence({ agingRatio: 0, wipOverloadRatio: 0, slipRatio: 0, throughputDelta: 0.2 });
    expect(r).toEqual({ score: 100, band: 'high' });
  });
  it('mixed risk -> medium band', () => {
    const r = deliveryConfidence({ agingRatio: 0.5, wipOverloadRatio: 0.4, slipRatio: 0.5, throughputDelta: -0.2 });
    // 1 - (0.3*0.5 + 0.25*0.4 + 0.3*0.5 + 0.15*0.2) = 1 - (0.15+0.10+0.15+0.03)=0.57 -> 57
    expect(r.score).toBe(57);
    expect(r.band).toBe('medium');
  });
  it('all-bad -> low and clamped at 0', () => {
    const r = deliveryConfidence({ agingRatio: 1, wipOverloadRatio: 1, slipRatio: 1, throughputDelta: -1 });
    expect(r.score).toBe(0);
    expect(r.band).toBe('low');
  });
});
