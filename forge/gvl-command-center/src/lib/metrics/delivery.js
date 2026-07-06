import { median } from '../util';

export function deliverySlip(rows, fields) {
  const slips = rows.map((r) => r.fields[fields.slip]).filter((v) => v != null);
  const slipped = slips.filter((v) => v > 0).length;
  const atRisk = rows
    .map((r) => ({
      key: r.key,
      summary: r.fields.summary,
      slip: r.fields[fields.slip],
      module: r.fields[fields.module]?.value || '—',
    }))
    .filter((r) => r.slip > 0)
    .sort((a, b) => b.slip - a.slip)
    .slice(0, 10);
  return {
    slipMedian: median(slips),
    slipped,
    onTime: slips.length - slipped,
    slipN: slips.length,
    // Empty population: null (NOT 0%). A fabricated 0% would band RED over zero data (T-027
    // false-band). The banded on-time-pct metric reads this field; null -> band(null) -> no band.
    onTimePct: slips.length ? Math.round(((slips.length - slipped) / slips.length) * 100) : null,
    atRisk,
  };
}
