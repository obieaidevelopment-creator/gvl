import { describe, it, expect } from 'vitest';
import { bandIntent, successFail, successRatePct, successRateIntent, trdCoveragePct, trdGaugeIntent, countTiles } from './format';

describe('ccb/format', () => {
  it('bandIntent maps registry bands to design-system intents', () => {
    expect(bandIntent('good')).toBe('success');
    expect(bandIntent('amber')).toBe('warning');
    expect(bandIntent(null)).toBe('neutral');
  });

  it('successFail returns success of (success+fail) closed outcomes', () => {
    expect(successFail({ success: 8, fail: 2 })).toEqual({ value: 8, total: 10 });
    // contract change: {} means no data — both fields are null, not 0
    expect(successFail({})).toEqual({ value: null, total: null });
  });

  it('successFail preserves a real 0 (genuine empty board)', () => {
    expect(successFail({ success: 0, fail: 0 })).toEqual({ value: 0, total: 0 });
  });

  it('successFail propagates null when a count field is null (failed read)', () => {
    expect(successFail({ success: null, fail: 2 })).toEqual({ value: null, total: null });
    expect(successFail({ success: 5, fail: null })).toEqual({ value: 5, total: null });
  });

  it('successRatePct = success of (success+fail) closed outcomes, as a percentage', () => {
    expect(successRatePct({ success: 8, fail: 2 })).toBe(80); // 8/10
  });

  it('successRatePct: an empty board (nothing closed) is null, never a fabricated 0% danger', () => {
    expect(successRatePct({ success: 0, fail: 0 })).toBeNull(); // no closed changes → No data, not red 0
    // a real 0 over a non-empty denominator (some closed, none succeeded) stays a legit 0% danger
    expect(successRatePct({ success: 0, fail: 3 })).toBe(0);
  });

  it('successRatePct returns null when any count field is null (failed read → no fabricated rate)', () => {
    expect(successRatePct({ success: null, fail: 2 })).toBeNull();
    expect(successRatePct({ success: 8, fail: null })).toBeNull();
    expect(successRatePct({})).toBeNull();
  });

  it('successRateIntent: null → neutral; numeric thresholds mirror the TRD gauge', () => {
    expect(successRateIntent(null)).toBe('neutral');
    expect(successRateIntent(95)).toBe('success');
    expect(successRateIntent(90)).toBe('success');
    expect(successRateIntent(75)).toBe('warning');
    expect(successRateIntent(70)).toBe('warning');
    expect(successRateIntent(50)).toBe('danger');
  });

  // G1 F1 fix: trdCoveragePct denominates on crDone (Change-Request-only Done) — the SAME
  // population trdMissing (backend) is computed over — not the both-type success+fail total.
  it('trdCoveragePct = share of Done Change Requests that carry a TRD', () => {
    expect(trdCoveragePct({ crDone: 10, trdMissing: 1 })).toBe(90); // 10 CR-Done, 9 with TRD
  });

  it('G1 F1 regression: 30 CR-Done (6 missing TRD) + 8 PM-Done folded into a both-type success/fail — must read 80%, not the old both-type-denominator 84%', () => {
    // Both-type composite: success=36, fail=2 → both-type done = 38 (30 CR-Done + 8 PM-Done).
    // The old bug used (success+fail)=38 as the denominator: (38-6)/38 = 84% — wrong, because
    // the 8 Done Post-Mortems pad the denominator while being excluded from trdMissing (PMs
    // never carry a TRD), silently counting as TRD-compliant. The fix denominates on crDone
    // (30, the SAME population trdMissing was computed against): (30-6)/30 = 80%.
    const data = { success: 36, fail: 2, crDone: 30, trdMissing: 6 };
    expect(trdCoveragePct(data)).toBe(80);
    expect(trdCoveragePct(data)).not.toBe(84);
  });

  it('trdCoveragePct: an empty board (no Done Change Requests) is null, never a fabricated 0% danger', () => {
    expect(trdCoveragePct({ crDone: 0, trdMissing: 0 })).toBeNull();
    // a real 0 over a non-empty denominator (Done CRs, none carry a TRD) stays a legit 0%
    expect(trdCoveragePct({ crDone: 2, trdMissing: 2 })).toBe(0);
  });

  it('trdCoveragePct returns null when any count field is null (failed read)', () => {
    expect(trdCoveragePct({ crDone: null, trdMissing: 0 })).toBeNull();
    expect(trdCoveragePct({ crDone: 8, trdMissing: null })).toBeNull(); // kills fabricated 100%
    expect(trdCoveragePct({})).toBeNull();
  });

  it('trdGaugeIntent: null → neutral (kills false-danger on failed reads)', () => {
    expect(trdGaugeIntent(null)).toBe('neutral');
    expect(trdGaugeIntent(undefined)).toBe('neutral');
  });

  it('trdGaugeIntent: numeric thresholds apply only on a real value', () => {
    expect(trdGaugeIntent(95)).toBe('success');
    expect(trdGaugeIntent(90)).toBe('success');
    expect(trdGaugeIntent(75)).toBe('warning');
    expect(trdGaugeIntent(70)).toBe('warning');
    expect(trdGaugeIntent(50)).toBe('danger');
    expect(trdGaugeIntent(0)).toBe('danger');
  });

  it('countTiles derives Total / Pending / Post-mortems / TRD-missing, flagging TRD gaps', () => {
    const tiles = countTiles({ total: 20, pending: 5, postmortems: 3, trdMissing: 1 });
    expect(tiles.map((t) => [t.value, t.label])).toEqual([
      ['20', 'Total'], ['5', 'Pending'], ['3', 'Post-mortems'], ['1', 'TRD missing'],
    ]);
    expect(tiles[3].intent).toBe('danger');
    expect(countTiles({ trdMissing: 0 })[3].intent).toBe('neutral');
  });

  it('countTiles: null fields render "—" and never trigger danger (failed read)', () => {
    const nullTiles = countTiles({ total: null, pending: null, postmortems: null, trdMissing: null });
    expect(nullTiles.map((t) => t.value)).toEqual(['—', '—', '—', '—']);
    expect(nullTiles[3].intent).toBe('neutral');
  });

  it('countTiles: real 0 renders "0" and keeps neutral intent', () => {
    const zeroTiles = countTiles({ total: 0, pending: 0, postmortems: 0, trdMissing: 0 });
    expect(zeroTiles.map((t) => t.value)).toEqual(['0', '0', '0', '0']);
    expect(zeroTiles[3].intent).toBe('neutral');
  });
});
