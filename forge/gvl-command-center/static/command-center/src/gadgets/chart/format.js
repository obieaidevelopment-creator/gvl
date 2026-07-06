// Pure chart data transforms — no @forge/* imports.

// Unit → formatValue opts (mirrors metric-tile/format.js UNIT_OPTS, kept local to avoid cross-gadget dep).
export const UNIT_OPTS = {
  percent: { percent: true },
  days:    { unit: 'd' },
  hours:   { unit: 'h' },
  count:   {},
  ratio:   { decimals: 2 },
};

// Filter a [{date:'YYYY-MM-DD', value}] series to the last `days` calendar days.
// Uses ISO date string comparison (lexicographic; ISO dates sort correctly).
export function toRechartsData(points, days) {
  if (!points || !points.length) return [];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return points.filter(p => p.date >= cutoffStr);
}

// Normalise agingWip bucket display labels and enforce BUCKETS order.
// Unknown keys in the input are ignored. Zero counts are included.
export function toBarData(value) {
  if (!value || !value.length) return [];
  const ORDER  = ['<7d', '7–14d', '14–30d', '30d+'];
  const LABELS = { '<7d': '< 7d', '7–14d': '7–14d', '14–30d': '14–30d', '30d+': '30d+' };
  const map = Object.fromEntries(value.map(v => [v.bucket, v.count]));
  return ORDER.filter(k => k in map).map(k => ({ bucket: LABELS[k], count: map[k] }));
}
