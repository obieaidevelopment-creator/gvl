import { median } from '../util';

// Returns the ISO 8601 week key (e.g. "2026-W02") for a resolved date string.
// ISO week: Monday-based. Week 1 is the week containing the first Thursday of the year.
function isoWeekKey(dateStr) {
  const d = new Date(dateStr);
  const day = d.getUTCDay() || 7; // Mon=1 … Sun=7
  // Shift to Thursday of this ISO week (Thursday defines the year of the week)
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() + (4 - day));
  const year = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const weekNum = Math.ceil(((thursday - jan1) / 86400000 + 1) / 7);
  return `${year}-W${String(weekNum).padStart(2, '0')}`;
}

// Compute weekly throughput statistics from a list of resolved issues.
// Returns { median, mean, n } where n = number of distinct ISO weeks observed.
// Empty population (no issues with resolutiondate) → { median: null, mean: null, n: 0 }
// to preserve the T-027/T-029/T-030 honest-empty contract: null flows into band() as no-band,
// never a fabricated 0 that paints a false GREEN/RED on an empty result.
export function throughputWeeklyStats(issues) {
  const resolved = issues.filter((i) => i.fields && i.fields.resolutiondate);
  if (!resolved.length) return { median: null, mean: null, n: 0 };

  const weekCounts = {};
  for (const i of resolved) {
    const key = isoWeekKey(i.fields.resolutiondate);
    weekCounts[key] = (weekCounts[key] || 0) + 1;
  }

  const counts = Object.values(weekCounts);
  const n = counts.length;
  const sum = counts.reduce((a, b) => a + b, 0);
  const mean = Math.round((sum / n) * 10) / 10;
  const med = median(counts);

  return { median: med, mean, n };
}
