import { describe, it, expect } from 'vitest';
import { bandIntent, deliveryStats, deliveryTargetFlag } from './format';

describe('delivery/format', () => {
  it('bandIntent maps registry bands to design-system intents', () => {
    expect(bandIntent('good')).toBe('success');
    expect(bandIntent('amber')).toBe('warning');
    expect(bandIntent('bad')).toBe('danger');
    expect(bandIntent(null)).toBe('neutral');
  });

  it('deliveryStats derives on-time / slipped / median-slip tiles from the composite payload', () => {
    const items = deliveryStats({ onTime: 8, slipped: 2, slipMedian: 5, slipN: 10, onTimePct: 80 });
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ value: '8', label: 'On time' });
    expect(items[1]).toMatchObject({ value: '2', label: 'Slipped', intent: 'danger' });
    expect(items[2]).toMatchObject({ value: '5d', label: 'Median slip' });
  });

  it('deliveryStats marks slipped neutral when none slipped, and tolerates a missing payload', () => {
    expect(deliveryStats({ onTime: 5, slipped: 0, slipMedian: 0 })[1].intent).toBe('neutral');
    const z = deliveryStats({});
    expect(z[0].value).toBe('0');
    expect(z[2].value).toBe('0d');
  });

  it('deliveryTargetFlag: a good band reads "On target" (success), never a below-target flag', () => {
    expect(deliveryTargetFlag({ value: 96, target: 90, band: 'good' }))
      .toEqual({ text: 'On target', intent: 'success' });
  });

  it('deliveryTargetFlag: an amber/bad band reads "N pts below target" with the band intent', () => {
    expect(deliveryTargetFlag({ value: 87, target: 90, band: 'amber' }))
      .toEqual({ text: '3 pts below target', intent: 'warning' });
    expect(deliveryTargetFlag({ value: 70, target: 90, band: 'bad' }))
      .toEqual({ text: '20 pts below target', intent: 'danger' });
  });

  it('deliveryTargetFlag: below-target band with no target falls back to a generic "Below target"', () => {
    expect(deliveryTargetFlag({ value: 87, target: null, band: 'bad' }))
      .toEqual({ text: 'Below target', intent: 'danger' });
  });

  it('deliveryTargetFlag: no flag for a neutral/unknown band or an absent value', () => {
    expect(deliveryTargetFlag({ value: 87, target: 90, band: null })).toBeNull();
    expect(deliveryTargetFlag({ value: null, target: 90, band: 'bad' })).toBeNull();
    expect(deliveryTargetFlag(null)).toBeNull();
  });
});
