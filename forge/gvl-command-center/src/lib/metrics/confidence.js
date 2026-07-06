import { clampPct } from '../util';

export function deliveryConfidence(signals) {
  const { agingRatio = 0, wipOverloadRatio = 0, slipRatio = 0, throughputDelta = 0 } = signals;
  const risk =
    0.3 * agingRatio +
    0.25 * wipOverloadRatio +
    0.3 * slipRatio +
    0.15 * Math.max(0, -throughputDelta);
  const score = clampPct(Math.round(100 - 100 * risk));
  const band = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';
  return { score, band };
}
