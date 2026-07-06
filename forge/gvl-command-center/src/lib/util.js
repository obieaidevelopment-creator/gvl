export function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function days(aIso, bIso) {
  return Math.round((new Date(aIso) - new Date(bIso)) / 86400000);
}

export function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

// Like pct, but an EMPTY population (whole <= 0) yields null, NOT a fabricated 0%. The ratio
// metrics (soc2-coverage, delivered-pct) use this for their banded value so an empty denominator
// renders "no data"/no band instead of a confident RED 0% (T-027 false-band). Kept separate from
// pct() so pct's 0-on-empty contract (and its callers) is unchanged.
export function ratioPct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export function clampPct(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}
