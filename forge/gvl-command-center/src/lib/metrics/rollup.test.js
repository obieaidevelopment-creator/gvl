import { describe, it, expect } from 'vitest';
import {
  SIZING_MAP,
  clampPct,
  leafChildContribution,
  sumChildren,
  computeExpectedSp,
  computeProgressPct,
  computeDeliveryRisk,
  computeDeliverySlip,
  computeRollup,
} from './rollup';

// Fixed "now" so date-relative math (remaining weeks / risk) is deterministic.
const NOW = new Date('2026-07-05T00:00:00Z').getTime();

describe('SIZING_MAP', () => {
  it('mirrors the cron sizing table for Epic and Project', () => {
    expect(SIZING_MAP.Epic).toEqual({ Small: 15, Medium: 30, Large: 60, Huge: 120 });
    expect(SIZING_MAP.Project).toEqual({ Small: 50, Medium: 120, Large: 250, Huge: 500 });
  });
});

describe('clampPct', () => {
  it('clamps above 100 down to 100', () => {
    expect(clampPct(112.5)).toBe(100);
  });
  it('clamps below 0 up to 0', () => {
    expect(clampPct(-5)).toBe(0);
  });
  it('passes through in-range values', () => {
    expect(clampPct(42.3)).toBe(42.3);
  });
  it('non-finite input -> null', () => {
    expect(clampPct(NaN)).toBe(null);
    expect(clampPct(undefined)).toBe(null);
  });
});

describe('leafChildContribution', () => {
  it('a Done child contributes its full SP as completed (status-category parity with the cron)', () => {
    expect(leafChildContribution(5, 'Done')).toEqual({ sp: 5, completedSp: 5 });
    expect(leafChildContribution(5, 'done')).toEqual({ sp: 5, completedSp: 5 }); // case-insensitive, cron uses .lower()
  });
  it('a non-Done child contributes 0 completed', () => {
    expect(leafChildContribution(8, 'In Progress')).toEqual({ sp: 8, completedSp: 0 });
    expect(leafChildContribution(8, 'To Do')).toEqual({ sp: 8, completedSp: 0 });
  });
  it('missing story points default to 0 (cron: `fields.get(...) or 0.0`)', () => {
    expect(leafChildContribution(null, 'Done')).toEqual({ sp: 0, completedSp: 0 });
    expect(leafChildContribution(undefined, 'To Do')).toEqual({ sp: 0, completedSp: 0 });
  });
});

describe('sumChildren', () => {
  it('empty/absent children -> null (no fabricated 0 — a genuinely childless parent has no data)', () => {
    expect(sumChildren([])).toEqual({ rollupActualSp: null, rollupCompletedSp: null });
    expect(sumChildren(undefined)).toEqual({ rollupActualSp: null, rollupCompletedSp: null });
    expect(sumChildren(null)).toEqual({ rollupActualSp: null, rollupCompletedSp: null });
  });
  it('sums sp and completedSp across children (partial case)', () => {
    const children = [
      leafChildContribution(5, 'Done'),
      leafChildContribution(3, 'In Progress'),
      leafChildContribution(2, 'Done'),
    ];
    expect(sumChildren(children)).toEqual({ rollupActualSp: 10, rollupCompletedSp: 7 });
  });
  it('all-resolved case: completed equals actual', () => {
    const children = [leafChildContribution(5, 'Done'), leafChildContribution(5, 'Done')];
    expect(sumChildren(children)).toEqual({ rollupActualSp: 10, rollupCompletedSp: 10 });
  });
  it('a parent with children that sum to zero SP is a real 0, not null (children exist, just unsized)', () => {
    const children = [leafChildContribution(0, 'To Do'), leafChildContribution(0, 'To Do')];
    expect(sumChildren(children)).toEqual({ rollupActualSp: 0, rollupCompletedSp: 0 });
  });
});

describe('computeExpectedSp', () => {
  it('resolves via SIZING_MAP by issue type + sizing', () => {
    expect(computeExpectedSp('Epic', 'Medium')).toBe(30);
    expect(computeExpectedSp('Project', 'Large')).toBe(250);
  });
  it('no sizing / unknown issue type -> null (no fabricated 0 target)', () => {
    expect(computeExpectedSp('Epic', null)).toBe(null);
    expect(computeExpectedSp('Epic', undefined)).toBe(null);
    expect(computeExpectedSp('Story', 'Medium')).toBe(null);
  });
});

describe('computeProgressPct — clamp + parity', () => {
  it('PARITY (UGVL-2017 live data): 135 completed / 150 actual = 90% exactly, matches stored cf10619', () => {
    expect(computeProgressPct(135, 150)).toBe(90);
  });
  it('CLAMP GUARD (UGVL-2017 live data): 135 completed / 120 expected = 112.5% raw, clamped to 100 (the bug that must not survive migration)', () => {
    expect(computeProgressPct(135, 120)).toBe(100);
  });
  it('null numerator (no completed data) -> null', () => {
    expect(computeProgressPct(null, 120)).toBe(null);
  });
  it('null/zero/negative denominator -> null (never a fabricated 0%)', () => {
    expect(computeProgressPct(10, null)).toBe(null);
    expect(computeProgressPct(10, 0)).toBe(null);
    expect(computeProgressPct(10, -5)).toBe(null);
  });
});

describe('computeDeliveryRisk', () => {
  it('no dates -> "No Dates", weeks/rate 0 (F2: parity with cron\'s `return "No Dates", 0.0, 0.0` — NOT null, so a parent that loses its dates clears its stale Remaining Weeks/Run Rate instead of leaving them stuck at an old value)', () => {
    const r = computeDeliveryRisk({ expectedSp: 30, completedSp: 10, startDate: null, endDate: null, issueType: 'Epic', nowMs: NOW });
    expect(r).toEqual({ status: 'No Dates', remainingWeeks: 0, requiredRunRate: 0 });
  });
  it('end date in the past with remaining work -> "Critical", weeks 0, rate 999 (cron sentinel)', () => {
    const r = computeDeliveryRisk({
      expectedSp: 30, completedSp: 10, startDate: '2026-06-01', endDate: '2026-06-15', issueType: 'Epic', nowMs: NOW,
    });
    expect(r).toEqual({ status: 'Critical', remainingWeeks: 0, requiredRunRate: 999 });
  });
  it('remaining work fits comfortably under the velocity baseline -> "On Track" (Epic baseline 5 SP/wk)', () => {
    // remaining = 30-10=20 over ~4 weeks (2026-07-05 -> 2026-08-02 = 28 days) = 5 SP/wk req == baseline -> not > baseline -> On Track
    const r = computeDeliveryRisk({
      expectedSp: 30, completedSp: 10, startDate: '2026-06-01', endDate: '2026-08-02', issueType: 'Epic', nowMs: NOW,
    });
    expect(r.status).toBe('On Track');
    expect(r.remainingWeeks).toBe(4);
    expect(r.requiredRunRate).toBe(5);
  });
  it('required run rate exceeds the Project baseline (15 SP/wk) -> "At Risk"', () => {
    // remaining = 150-0=150 over 2 weeks (2026-07-05 -> 2026-07-19 = 14 days) = 75 SP/wk > 15 -> At Risk
    const r = computeDeliveryRisk({
      expectedSp: 150, completedSp: 0, startDate: '2026-06-01', endDate: '2026-07-19', issueType: 'Project', nowMs: NOW,
    });
    expect(r.status).toBe('At Risk');
    expect(r.remainingWeeks).toBe(2);
    expect(r.requiredRunRate).toBe(75);
  });
  it('remaining work is zero -> "On Track" regardless of run rate (cron: remaining_sp==0 short-circuits)', () => {
    const r = computeDeliveryRisk({
      expectedSp: 30, completedSp: 30, startDate: '2026-06-01', endDate: '2026-07-19', issueType: 'Epic', nowMs: NOW,
    });
    expect(r.status).toBe('On Track');
  });
  it('no data (null expected/completed — genuinely childless parent) -> status null, not a fabricated On Track', () => {
    const r = computeDeliveryRisk({ expectedSp: null, completedSp: null, startDate: '2026-06-01', endDate: '2026-08-01', issueType: 'Epic', nowMs: NOW });
    expect(r).toEqual({ status: null, remainingWeeks: null, requiredRunRate: null });
  });

  // F1 (G1 bounce): the daily job fires at a non-midnight time-of-day. `nowMs` must be
  // normalized to a date-only (UTC calendar day) boundary before the day-delta, so the
  // classification depends only on WHICH DAY the job runs, never WHAT HOUR — otherwise
  // fractional-day leftovers make Math.round (rounds up) diverge from the cron's Python
  // `.days` (floors), flipping Delivery Risk between runs of the same day.
  it('non-midnight nowMs: still classifies "At Risk" once truncated to its calendar date (parity with cron whole-day semantics)', () => {
    // now = 2026-07-06 06:00 UTC -> calendar date 2026-07-06. end=2026-08-02 -> delta=27 days.
    // remaining=20 over 27/7=3.857 weeks -> reqRate=5.185 > Epic baseline 5 -> At Risk.
    const nonMidnightNow = new Date('2026-07-06T06:00:00Z').getTime();
    const r = computeDeliveryRisk({
      expectedSp: 30, completedSp: 10, startDate: '2026-06-01', endDate: '2026-08-02', issueType: 'Epic', nowMs: nonMidnightNow,
    });
    expect(r.status).toBe('At Risk');
    expect(r.remainingWeeks).toBe(3.86);
    expect(r.requiredRunRate).toBe(5.19);
  });
  it('non-midnight nowMs is deterministic: any time-of-day on the same calendar date yields the identical classification', () => {
    const early = computeDeliveryRisk({
      expectedSp: 30, completedSp: 10, startDate: '2026-06-01', endDate: '2026-08-02', issueType: 'Epic',
      nowMs: new Date('2026-07-06T00:00:01Z').getTime(),
    });
    const late = computeDeliveryRisk({
      expectedSp: 30, completedSp: 10, startDate: '2026-06-01', endDate: '2026-08-02', issueType: 'Epic',
      nowMs: new Date('2026-07-06T23:59:59Z').getTime(),
    });
    expect(early).toEqual(late);
    expect(early.status).toBe('At Risk');
  });
});

describe('computeDeliverySlip', () => {
  it('PARITY (slip_precompute.py): Target end minus Baseline Target End, in days', () => {
    expect(computeDeliverySlip('2026-08-31', '2026-08-10')).toBe(21);
  });
  it('negative slip (finished early) is a real signed value', () => {
    expect(computeDeliverySlip('2026-08-01', '2026-08-10')).toBe(-9);
  });
  it('missing either date -> null (no fabricated slip)', () => {
    expect(computeDeliverySlip(null, '2026-08-10')).toBe(null);
    expect(computeDeliverySlip('2026-08-31', null)).toBe(null);
  });
});

describe('computeRollup — end-to-end nearest cases', () => {
  it('empty children -> honest nulls throughout, never a fabricated 0 or On Track', () => {
    const r = computeRollup({
      issueType: 'Epic', sizing: 'Medium', startDate: '2026-06-01', endDate: '2026-07-15',
      baselineEndDate: '2026-07-01', children: [], nowMs: NOW,
    });
    expect(r.rollupActualSp).toBe(null);
    expect(r.rollupCompletedSp).toBe(null);
    expect(r.tshirtProgressPct).toBe(null);
    expect(r.actualProgressPct).toBe(null);
    expect(r.deliveryRiskStatus).toBe(null);
    expect(r.remainingWeeks).toBe(null);
    expect(r.requiredRunRate).toBe(null);
    expect(r.expectedSp).toBe(30);
    expect(r.deliverySlipDays).toBe(14);
  });

  it('partial completion — mirrors PARITY case (UGVL-2017): actual 150, completed 135', () => {
    // Two children summing to the same actual/completed as UGVL-2017's stored fields
    // (135 completed of 150 actual) to prove the aggregate + clamp match the live record.
    const children = [leafChildContribution(135, 'Done'), leafChildContribution(15, 'In Progress')];
    const r = computeRollup({
      issueType: 'Project', sizing: 'Large', startDate: '2026-06-01', endDate: '2026-08-31',
      baselineEndDate: '2026-08-10', children, nowMs: NOW,
    });
    expect(r.expectedSp).toBe(250); // Large/Project per SIZING_MAP (not UGVL-2017's actual sizing — isolates the math)
    expect(r.rollupActualSp).toBe(150);
    expect(r.rollupCompletedSp).toBe(135);
    expect(r.actualProgressPct).toBe(90); // parity with stored cf10619=90.0
    expect(r.deliverySlipDays).toBe(21); // parity with stored cf10779=21.0
  });

  it('all-resolved children -> progress 100, no clamp needed', () => {
    const children = [leafChildContribution(30, 'Done')];
    const r = computeRollup({
      issueType: 'Epic', sizing: 'Medium', startDate: '2026-06-01', endDate: '2026-07-15',
      baselineEndDate: '2026-07-15', children, nowMs: NOW,
    });
    expect(r.rollupActualSp).toBe(30);
    expect(r.rollupCompletedSp).toBe(30);
    expect(r.tshirtProgressPct).toBe(100);
    expect(r.actualProgressPct).toBe(100);
  });

  it('>100% guard — CLAMP PARITY (UGVL-2017): completed 135 vs expected 120 -> tshirt progress clamps to 100, never 112.5', () => {
    const children = [leafChildContribution(135, 'Done')];
    const r = computeRollup({
      issueType: 'Project', sizing: 'Medium', startDate: '2026-06-01', endDate: '2026-08-31',
      baselineEndDate: '2026-08-10', children, nowMs: NOW,
    });
    expect(r.expectedSp).toBe(120); // Medium/Project
    expect(r.rollupActualSp).toBe(135);
    expect(r.rollupCompletedSp).toBe(135);
    expect(r.tshirtProgressPct).toBe(100); // raw would be 112.5 — clamp guard
    expect(r.actualProgressPct).toBe(100);
  });
});
