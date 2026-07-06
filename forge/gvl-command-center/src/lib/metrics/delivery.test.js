import { describe, it, expect } from 'vitest';
import { deliverySlip } from './delivery';

const F = { slip: 'customfield_10779', module: 'customfield_10746' };
const row = (key, slip, mod) => ({ key, fields: { summary: key, [F.slip]: slip, [F.module]: mod ? { value: mod } : null } });

describe('deliverySlip', () => {
  it('aggregates slip stats and at-risk list', () => {
    const rows = [row('A', 5, 'CVI'), row('B', -2, 'MVL'), row('C', 0, null), row('D', 12, 'PTF')];
    const r = deliverySlip(rows, F);
    expect(r.slipN).toBe(4);
    expect(r.slipped).toBe(2);            // A(5), D(12)
    expect(r.onTime).toBe(2);
    expect(r.slipMedian).toBe(2.5);       // median of [-2,0,5,12]
    expect(r.onTimePct).toBe(50);
    expect(r.atRisk.map((x) => x.key)).toEqual(['D', 'A']); // desc by slip
    expect(r.atRisk[0]).toMatchObject({ key: 'D', slip: 12, module: 'PTF' });
  });
  it('ignores null slip values', () => {
    const r = deliverySlip([row('A', null, 'CVI')], F);
    expect(r.slipN).toBe(0);
    expect(r.atRisk).toEqual([]);
  });
  it('empty population -> onTimePct null (no fabricated 0% -> no false RED) — T-027', () => {
    // An empty/filtered-out delivery population must NOT report 0% on-time (which bands RED);
    // it has no data, so onTimePct is null -> band(null) yields NO band.
    expect(deliverySlip([], F).onTimePct).toBe(null);
    expect(deliverySlip([row('A', null, 'CVI')], F).onTimePct).toBe(null);
  });
});
