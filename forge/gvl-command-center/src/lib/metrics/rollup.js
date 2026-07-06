// Delivery / forecast rollup — pure compute, mirrors the retired laptop cron
// jira-admin-tools/sync_sizing_and_forecasting.py's math (parity is the goal) plus
// jira-admin-tools/slip_precompute.py's Delivery Slip formula, migrated into the
// native Forge scheduled job (T-053 / design spec §3B).
//
// Two deliberate corrections over the cron:
//  1. Progress % (cf10618/10619) is CLAMPED to [0,100]. The cron produced 112.5% on
//     UGVL-2017 (135 completed / 120 expected) — that bug must not survive migration.
//  2. Null-honoring: a genuinely childless parent (no children at all) returns null
//     for its rollup sums / progress / risk — never a fabricated 0 or a false "On Track".
//     A parent WITH children that happen to sum to 0 SP (unsized work) is a real 0,
//     not null — only "no children" is null.
//
// Pure module — no @forge/* imports, no Jira calls. src/rollupservice.js is the thin
// glue that fetches parents/children and writes these values back as-app.

export const SIZING_MAP = {
  Epic: { Small: 15, Medium: 30, Large: 60, Huge: 120 },
  Project: { Small: 50, Medium: 120, Large: 250, Huge: 500 },
};

// cron: `baseline = 15.0 if issue_type == "Project" else 5.0`
const VELOCITY_BASELINE = { Project: 15, Epic: 5 };

// Clamp a percentage to [0,100]. Non-finite input -> null (no data, not a fabricated 0).
export function clampPct(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

// One leaf child's (Story/Bug) contribution to its parent's rollup.
// Parity: cron sums `child["sp"]` (defaulting missing points to 0) into actual, and
// adds it to completed only when `child["status_category"].lower() == "done"`.
export function leafChildContribution(storyPoints, statusCategory) {
  const sp = Number(storyPoints) || 0;
  const completedSp = String(statusCategory || '').toLowerCase() === 'done' ? sp : 0;
  return { sp, completedSp };
}

// Sum a parent's children contributions. Each child: { sp, completedSp } — either a
// leafChildContribution() result, or (when rolling Epics up into a Project) a child
// Epic's own already-computed { rollupActualSp: sp, rollupCompletedSp: completedSp }.
// A genuinely empty/absent children list -> null totals (honest "no data"), distinct
// from a non-empty list whose points happen to sum to 0.
export function sumChildren(children) {
  if (!Array.isArray(children) || children.length === 0) {
    return { rollupActualSp: null, rollupCompletedSp: null };
  }
  let rollupActualSp = 0;
  let rollupCompletedSp = 0;
  for (const c of children) {
    rollupActualSp += Number(c && c.sp) || 0;
    rollupCompletedSp += Number(c && c.completedSp) || 0;
  }
  return { rollupActualSp, rollupCompletedSp };
}

// Expected SP from the parent's Sizing (T-shirt size) selection + issue type.
// No sizing set, or an issue type outside {Epic, Project} -> null (never a fabricated 0 target).
export function computeExpectedSp(issueType, sizing) {
  const map = SIZING_MAP[issueType];
  if (!map || !sizing || !(sizing in map)) return null;
  return map[sizing];
}

// Progress % = numerator/denominator*100, rounded to 1dp (cron: round(...,1)) and
// clamped to [0,100]. Null-honoring: a null numerator, or a non-positive/absent
// denominator, -> null (no data), never a fabricated 0% or a false reading.
export function computeProgressPct(numerator, denominator) {
  if (numerator === null || numerator === undefined) return null;
  if (typeof denominator !== 'number' || !Number.isFinite(denominator) || denominator <= 0) return null;
  const raw = (numerator / denominator) * 100;
  const rounded = Math.round(raw * 10) / 10;
  return clampPct(rounded);
}

function parseDate(d) {
  if (!d) return null;
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

// Truncate a timestamp to its UTC calendar-date midnight. Used to normalize "now" before
// any day-delta math (F1 fix): the daily scheduled job fires at an arbitrary time-of-day,
// and dStart/dEnd are already date-only (parseDate). Without also truncating "now", the
// day-delta carries a fractional-day leftover whose rounding (round vs the cron's
// Python `.days` floor) — and even whether "now" is read in UTC vs local time — can flip
// the classification depending on what hour the job happens to run. Truncating all three
// operands to UTC midnight makes the delta an exact whole-day integer by construction:
// deterministic per calendar day, independent of fire time, matching the cron's
// whole-day .days semantics without the round/floor ambiguity.
function dateOnlyUtc(ms) {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Delivery risk status + Remaining Weeks + Required Run Rate.
// Parity with the cron's calculate_delivery_risk — remaining_sp already floors at 0
// there (Math.max(0, expected-completed)), so no >100%-style bug lives on this side;
// the clamp lives entirely in computeProgressPct.
export function computeDeliveryRisk({ expectedSp, completedSp, startDate, endDate, issueType, nowMs = Date.now() }) {
  // No sizing / no children data at all -> no basis for a risk read. Null, not "On Track".
  if (expectedSp === null || expectedSp === undefined || completedSp === null || completedSp === undefined) {
    return { status: null, remainingWeeks: null, requiredRunRate: null };
  }

  const remainingSp = Math.max(0, expectedSp - completedSp);
  const dStart = parseDate(startDate);
  const dEnd = parseDate(endDate);
  const dNow = dateOnlyUtc(nowMs);

  if (!dStart || !dEnd) {
    // F2: parity with the cron's `return "No Dates", 0.0, 0.0` — write 0, not null, so a
    // parent that loses its dates clears any stale Remaining Weeks/Run Rate rather than
    // leaving an old value sitting next to a "No Dates" status.
    return { status: 'No Dates', remainingWeeks: 0, requiredRunRate: 0 };
  }

  if (dEnd.getTime() < dNow.getTime() && remainingSp > 0) {
    return { status: 'Critical', remainingWeeks: 0, requiredRunRate: 999 };
  }

  const effectiveStart = dNow.getTime() > dStart.getTime() ? dNow : dStart;
  const deltaDays = Math.round((dEnd.getTime() - effectiveStart.getTime()) / DAY_MS);
  const remainingWeeks = Math.max(0.1, deltaDays / 7);
  const requiredRunRate = remainingSp / remainingWeeks;

  const baseline = VELOCITY_BASELINE[issueType] ?? VELOCITY_BASELINE.Epic;
  let status;
  if (remainingSp === 0) status = 'On Track';
  else if (requiredRunRate > baseline) status = 'At Risk';
  else status = 'On Track';

  return {
    status,
    remainingWeeks: Math.round(remainingWeeks * 100) / 100,
    requiredRunRate: Math.round(requiredRunRate * 100) / 100,
  };
}

// Delivery Slip (days) = Target end − Baseline Target End, in days.
// Parity with jira-admin-tools/slip_precompute.py's `do_values()` (a one-time backfill
// script) — migrated here so the daily job keeps cf10779 current, not just a one-off.
export function computeDeliverySlip(targetEndDate, baselineEndDate) {
  const t = parseDate(targetEndDate);
  const b = parseDate(baselineEndDate);
  if (!t || !b) return null;
  return Math.round((t.getTime() - b.getTime()) / DAY_MS);
}

// Top-level: compute the full rollup-field set for one Project/Epic parent.
// `children` is the pre-built contribution list (see leafChildContribution /
// child-Epic-as-contribution) — rollup.js stays Jira-shape-agnostic; rollupservice.js
// builds this list from live issue data.
export function computeRollup({ issueType, sizing, startDate, endDate, baselineEndDate, children, nowMs = Date.now() }) {
  const { rollupActualSp, rollupCompletedSp } = sumChildren(children);
  const expectedSp = computeExpectedSp(issueType, sizing);
  const tshirtProgressPct = computeProgressPct(rollupCompletedSp, expectedSp);
  const actualProgressPct = computeProgressPct(rollupCompletedSp, rollupActualSp);
  const { status, remainingWeeks, requiredRunRate } = computeDeliveryRisk({
    expectedSp, completedSp: rollupCompletedSp, startDate, endDate, issueType, nowMs,
  });
  const deliverySlipDays = computeDeliverySlip(endDate, baselineEndDate);

  return {
    expectedSp,
    rollupActualSp,
    rollupCompletedSp,
    tshirtProgressPct,
    actualProgressPct,
    remainingWeeks,
    requiredRunRate,
    deliveryRiskStatus: status,
    deliverySlipDays,
  };
}
