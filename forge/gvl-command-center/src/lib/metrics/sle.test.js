import { describe, it, expect } from 'vitest';
import { sleSummary, SLE_DEFAULT } from './sle';

describe('SLE_DEFAULT — documented Q-011 placeholder target', () => {
  it('defaults to 85% within 14 days', () => {
    expect(SLE_DEFAULT).toEqual({ targetDays: 14, targetPct: 85 });
  });
});

describe('sleSummary — cycle-time percentiles + attainment vs a configurable target', () => {
  // history: 10 completed items, cycle times in days, sorted ascending
  const history = [1, 3, 4, 7, 9, 12, 15, 18, 21, 30];

  it('returns the full key set with computed values for a populated history', () => {
    const s = sleSummary(history, { targetDays: 14, targetPct: 85 });
    expect(s.n).toBe(10);
    expect(s.targetDays).toBe(14);
    expect(s.targetPct).toBe(85);
    // nearest-rank percentiles over the 10-item sample
    expect(s.p50).toBe(9);   // ceil(0.5*10)=5 → index 4 → 9
    expect(s.p85).toBe(21);  // ceil(0.85*10)=9 → index 8 → 21
    expect(s.p95).toBe(30);  // ceil(0.95*10)=10 → index 9 → 30
    // 6 of 10 items (1,3,4,7,9,12) complete within 14 days → 60.0%
    expect(s.attainmentPct).toBe(60);
    // committed value: the cycle time the targetPct (85%) of items finish within
    expect(s.commitmentDays).toBe(21);
    // realised attainment (60%) is below the 85% commitment → SLE not met
    expect(s.met).toBe(false);
  });

  it('reports met = true when realised attainment meets/exceeds the committed confidence', () => {
    // target 50% within 14 days; 60% finish within 14 → met
    const s = sleSummary(history, { targetDays: 14, targetPct: 50 });
    expect(s.met).toBe(true);
    expect(s.attainmentPct).toBe(60);
  });

  it('EMPTY population → n:0 and ALL value fields null (no false band) — the T-027 trap', () => {
    const s = sleSummary([], { targetDays: 14, targetPct: 85 });
    expect(s.n).toBe(0);
    expect(s.p50).toBeNull();
    expect(s.p85).toBeNull();
    expect(s.p95).toBeNull();
    expect(s.commitmentDays).toBeNull();
    expect(s.attainmentPct).toBeNull();
    expect(s.met).toBeNull();
    // target echoes back so the gadget can still show "what we measure against"
    expect(s.targetDays).toBe(14);
    expect(s.targetPct).toBe(85);
  });

  it('met is true at the EXACT boundary (17/20 = 85% within target, targetPct 85) — no FP flip', () => {
    // 17 items at 10d (within 14), 3 at 20d (beyond). attainment = 17/20 = 0.85 exactly intended.
    const hist = [...Array(17).fill(10), ...Array(3).fill(20)];
    const s = sleSummary(hist, { targetDays: 14, targetPct: 85 });
    expect(s.attainmentPct).toBe(85);
    expect(s.met).toBe(true); // 0.85 is 84.999.. in IEEE754; met must use the rounded attainment
  });

  it('single completed item → real values, never null on a non-empty population', () => {
    const s = sleSummary([5], { targetDays: 14, targetPct: 85 });
    expect(s.n).toBe(1);
    expect(s.p50).toBe(5);
    expect(s.p95).toBe(5);
    expect(s.attainmentPct).toBe(100);
    expect(s.met).toBe(true);
  });
});
