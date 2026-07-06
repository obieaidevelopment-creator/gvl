// T-041 P2b Stage 1 — series.js: pure time-bucketing helper. No @forge/* imports.
//
// bucketWindows({start, end, interval}) → [{label, start, end}]
//   Splits the INCLUSIVE ISO range [start,end] into consecutive, non-overlapping windows,
//   each itself an inclusive ISO {start,end} plus a short display label. Consumed by
//   getMetricSeries, which runs ONE scoped, windowed search per returned window (the
//   correctness spine — see metricservice.getMetricSeries). Because each window feeds the
//   validated dateClause sink (via buildScopedJql), the bounds MUST be strict ISO dates.
//
// Empty/invalid/start>end → [] (fail-closed: the resolver renders "no data").
//   - interval 'week'/'day': fixed-step windows; the trailing window is capped at `end`.
//   - interval 'month': CALENDAR-month windows (label = 3-letter MMM); leading/trailing
//     partial months are capped at the range bounds.
//
// This is DEFENCE-IN-DEPTH GUARD #1: bucketWindows only ever emits ISO dates from its own
// iso() serialiser, so evil input never reaches the date sink through this path. GUARD #2 is
// registry.dateClause/isIsoDate inside buildScopedJql (proven independently in the tests).
import { isIsoDate } from './filters';

const MS_DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Parse a strict ISO date to a UTC Date at 00:00:00Z (matching isIsoDate's own round-trip).
function toUtc(s) {
  return new Date(`${s}T00:00:00Z`);
}
// Serialise a UTC Date back to YYYY-MM-DD.
function iso(d) {
  return d.toISOString().slice(0, 10);
}
function addDays(d, n) {
  return new Date(d.getTime() + n * MS_DAY);
}

export function bucketWindows({ start, end, interval } = {}) {
  // Both bounds must be strict ISO and non-contradictory (ISO lexical compare is correct for
  // fixed-width YYYY-MM-DD). Otherwise → [] (the resolver treats an empty window list as no data).
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) return [];

  const endD = toUtc(end);

  if (interval === 'week' || interval === 'day') {
    const step = interval === 'week' ? 7 : 1;
    const out = [];
    let cur = toUtc(start);
    let i = 1;
    while (cur.getTime() <= endD.getTime()) {
      const candidateEnd = addDays(cur, step - 1);
      const wEnd = candidateEnd.getTime() > endD.getTime() ? endD : candidateEnd;
      out.push({ label: `W${i}`, start: iso(cur), end: iso(wEnd) });
      cur = addDays(wEnd, 1); // next window starts the day after → no gap, no overlap
      i += 1;
    }
    return out;
  }

  if (interval === 'month') {
    const out = [];
    let cur = toUtc(start);
    while (cur.getTime() <= endD.getTime()) {
      const y = cur.getUTCFullYear();
      const mo = cur.getUTCMonth();
      // Day 0 of the NEXT month === the last calendar day of THIS month.
      const monthEnd = new Date(Date.UTC(y, mo + 1, 0));
      const wEnd = monthEnd.getTime() > endD.getTime() ? endD : monthEnd;
      out.push({ label: MONTHS[mo], start: iso(cur), end: iso(wEnd) });
      cur = addDays(wEnd, 1); // first of next month (full month), or past end (capped) → loop exits
    }
    return out;
  }

  return []; // unknown/missing interval — invalid → no windows
}

// T-042 P1b — rolling-window ISO helpers. These are NOT a JQL composer: they only produce
// strict-ISO YYYY-MM-DD strings (from Date arithmetic) that are fed back into bucketWindows,
// which itself is GUARD #1 (re-validates via isIsoDate before any bound reaches the date sink).
// reportservice uses them for the rolling last-N window: end=todayIso(), start=shiftIso(end,-Δ).

// UTC "today" as YYYY-MM-DD, via the same iso() serialiser the windows use (self-consistent).
export function todayIso() {
  return iso(new Date());
}

// Shift a strict-ISO date by an integer number of UTC days, returning YYYY-MM-DD. Fail-closed:
// a non-ISO input or non-integer day count → null, so a downstream bucketWindows call yields []
// ("no data") rather than composing an out-of-range or malformed bound.
export function shiftIso(isoStr, days) {
  if (!isIsoDate(isoStr) || !Number.isInteger(days)) return null;
  return iso(addDays(toUtc(isoStr), days));
}

// First day of the calendar month `n` months before the month of `isoStr` (YYYY-MM-01).
// Used for the rolling-N MONTH window so it anchors to a calendar boundary — bucketWindows then
// yields EXACTLY N calendar months (the trailing month is "so far"), never the 1-2 day leading
// partial (mislabelled as a whole month) that a fixed-31-day step would prepend. Fail-closed → null.
export function monthsAgoIso(isoStr, n) {
  if (!isIsoDate(isoStr) || !Number.isInteger(n)) return null;
  const [y, m] = isoStr.split('-').map(Number);
  return iso(new Date(Date.UTC(y, (m - 1) - n, 1)));
}
