import { median, days } from '../util';

export function leadTimeStats(issues) {
  const ds = issues
    .filter((i) => i.fields.resolutiondate && i.fields.created)
    .map((i) => days(i.fields.resolutiondate, i.fields.created))
    .filter((d) => d >= 0)
    .sort((a, b) => a - b);
  // Empty population: null stats (NOT a fabricated 0). A 0 here would flow into band() and paint
  // a confident GREEN over zero data (T-027 false-band). n stays the truthful count 0. Mirrors the
  // empty->null contract in metrics/cycletime.js (percentile/attainment).
  if (!ds.length) return { median: null, p85: null, n: 0 };
  const idx = Math.min(ds.length - 1, Math.ceil(0.85 * ds.length) - 1);
  return { median: median(ds), p85: ds[idx], n: ds.length };
}
