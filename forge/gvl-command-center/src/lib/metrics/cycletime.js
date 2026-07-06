import { days } from '../util';

// Cycle-time history + percentile compute lib — GENERAL and SLE-agnostic by design.
// Monte Carlo (#8, deferred) seeds its simulation from cycleTimeHistory() and the future
// Phase-3 cycle-time scatter reuses the same sample, so nothing here knows about SLE
// targets/attainment (that framing lives in sle.js). No @forge/* imports — plain data in/out.

// Per-issue cycle time in WHOLE DAYS, using the completion interval available org-wide on
// every resolved issue: resolutiondate − created (the same interval the overview lead-time
// KPI and leadTimeStats already use; see src/lib/metrics/leadtime.js). Returns null when the
// issue is not resolved, is missing either date, or the interval is negative (a data error) —
// NEVER a false 0, so an un-completed item can never masquerade as a 0-day cycle.
// NOTE: this is the created→done interval; a strict in-progress→done cycle time would need a
// per-issue changelog (expand=changelog), which the shared read path does not fetch — that
// refinement is deferred (Phase-3), and this interval keeps the SLE numbers consistent with
// the existing org-wide lead-time figures.
export function cycleTimeDays(issue) {
  const f = (issue && issue.fields) || {};
  if (!f.created || !f.resolutiondate) return null;
  const d = days(f.resolutiondate, f.created);
  return d >= 0 ? d : null;
}

// Reusable cycle-time history: the SORTED-ASCENDING array of per-issue cycle times over a
// population, with un-computable issues dropped. Empty population → [] (no false data).
export function cycleTimeHistory(issues) {
  return (issues || [])
    .map(cycleTimeDays)
    .filter((d) => d != null)
    .sort((a, b) => a - b);
}

// Nearest-rank percentile over a numeric sample. `p` is a fraction in [0, 1].
// Returns null for an empty sample (NO false 0 — the T-027 trap).
// Method: NEAREST-RANK (no interpolation) — the value at 1-based rank ceil(p·n), i.e. the
// smallest sample value V such that at least a fraction p of the sample is ≤ V. Chosen because
// (a) it matches the existing leadTimeStats p85, and (b) an SLE commitment ("X% of items finish
// within V days") is an empirical-CDF statement, which nearest-rank expresses exactly.
// p ≤ 0 → min; p ≥ 1 → max. Sorts its input, so callers may pass unsorted samples.
export function percentile(samples, p) {
  const s = (samples || []).slice().sort((a, b) => a - b);
  if (!s.length) return null;
  if (p <= 0) return s[0];
  if (p >= 1) return s[s.length - 1];
  const rank = Math.ceil(p * s.length); // 1-based
  const idx = Math.min(s.length - 1, Math.max(0, rank - 1));
  return s[idx];
}

// Attainment: the fraction (0..1) of the sample at or BELOW `threshold` (inclusive).
// Returns null for an empty sample (NO false 0). General — SLE uses it to answer
// "what share of items finished within N days", but it is just an empirical-CDF lookup.
export function attainment(samples, threshold) {
  const s = samples || [];
  if (!s.length) return null;
  return s.filter((d) => d <= threshold).length / s.length;
}
