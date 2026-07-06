import { percentile, attainment } from './cycletime';

// SLE (Service Level Expectation) framing layer on top of the general cycle-time lib.
// An SLE is two numbers: a target cycle time `targetDays` and the committed confidence
// `targetPct` — e.g. "85% of items complete within 14 days". This module turns a cycle-time
// history into the summary the SLE gadget renders, against a configurable target.

// Default SLE target — a DEFENSIBLE PLACEHOLDER, not the authoritative commitment. The real
// value is a product/stakeholder call (Q-011); the gadget ships this default and exposes it
// as an Edit config field so an admin can set it later. 85%/14d chosen because the 85th
// percentile is the ActionableAgile/SLE catalog convention and 14 days is a two-week delivery
// cadence — a sane default for a software org.
export const SLE_DEFAULT = { targetDays: 14, targetPct: 85 };

// Build the SLE summary for a cycle-time history (sorted or not) against {targetDays,targetPct}.
// CRITICAL: an EMPTY history yields n:0 and ALL value fields null — never a confident 0% / 0-day
// band (T-027). The target always echoes back so the gadget can still show what it measures
// against. Pure: no I/O, no @forge/* imports.
export function sleSummary(history, target) {
  const t = target || {};
  const targetDays = Number(t.targetDays);
  const targetPct = Number(t.targetPct);
  const n = (history || []).length;

  const att = attainment(history, targetDays); // fraction 0..1, or null when empty
  const attainmentPct = att == null ? null : Math.round(att * 1000) / 10;

  return {
    n,
    targetDays,
    targetPct,
    p50: percentile(history, 0.5),
    p85: percentile(history, 0.85),
    p95: percentile(history, 0.95),
    // the cycle time the committed share (targetPct) of items actually finish within
    commitmentDays: percentile(history, targetPct / 100),
    // realised share (0..100, 1-dp) of items completing within targetDays
    attainmentPct,
    // SLE met when realised attainment meets/exceeds the committed confidence; null when empty.
    // Compares the ROUNDED attainmentPct (the displayed value) so "met" can never disagree with
    // the shown percentage and no IEEE754 boundary case (e.g. 0.85 → 84.999..) flips the verdict.
    met: attainmentPct == null ? null : attainmentPct >= targetPct,
  };
}
