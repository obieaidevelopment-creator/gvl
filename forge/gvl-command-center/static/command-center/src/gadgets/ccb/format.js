// Pure transforms for the CCB/Release flagship gadget — no @forge/* imports.
// ccb() returns total, success (=done-fail), fail, pending, postmortems, trdMissing.
// "Closed" CCB items = success + fail; trdMissing is among those closed items.

const BAND_INTENT = { good: 'success', amber: 'warning', bad: 'danger' };
export function bandIntent(band) {
  return BAND_INTENT[band] || 'neutral';
}

// Success vs fail closed outcomes, for the RatioTile (success of success+fail).
// Preserves null from a failed count read — does NOT coerce null → 0.
export function successFail(data) {
  const s = data?.success ?? null;
  const f = data?.fail ?? null;
  return { value: s, total: s == null || f == null ? null : s + f };
}

// Success rate = success / (success + fail) closed outcomes, as a percentage. Feeds the
// band-coloured success-rate GaugeTile (same half-donut idiom as the TRD gauge — no lone ring).
// Returns null if any count field is null (failed read), so the gauge shows "No data", never 0%.
export function successRatePct(data) {
  const s = data?.success ?? null;
  const f = data?.fail ?? null;
  if (s == null || f == null) return null;
  const closed = s + f;
  // Empty board (nothing closed) → null → GaugeTile "No data", never a red 0 that reads as
  // "everything failed". A real 0 over a non-empty denominator stays a legitimate 0% danger.
  return closed > 0 ? Math.round((s / closed) * 100) : null;
}

// Intent for the success-rate GaugeTile — mirrors trdGaugeIntent's thresholds so the two
// gauges read in one vocabulary. null (failed read) → neutral, never a false danger.
export function successRateIntent(pct) {
  if (pct == null) return 'neutral';
  return pct >= 90 ? 'success' : pct >= 70 ? 'warning' : 'danger';
}

// Share of Done Change Requests that carry a TRD (Technical Review Document).
// G1 F1 fix: TRD is a Change-Request-only concept — trdMissing (backend) is computed only
// over Done Change Requests, so this denominator MUST be the same CR-only Done population
// (data.crDone), not the both-type success+fail total. success/fail mix in Done Post-Mortems,
// which are excluded from trdMissing (never carried a TRD) — using success+fail as the
// denominator would let those Post-Mortems silently count as TRD-compliant, inflating the
// percentage (e.g. 30 CR-Done w/ 6 missing + 8 PM-Done: correct 80%, old bug gave 84%).
// Returns null if any count field is null (failed read), to prevent fabricating a percentage.
export function trdCoveragePct(data) {
  const crDone = data?.crDone ?? null;
  const missing = data?.trdMissing ?? null;
  if (crDone == null || missing == null) return null;
  // Empty board (no Done Change Requests) → null → GaugeTile "No data", not a fabricated 0%
  // danger. A real 0 over a non-empty denominator (Done CRs, none carry a TRD) stays legit 0%.
  return crDone > 0 ? Math.round(((crDone - missing) / crDone) * 100) : null;
}

// Intent for the TRD-coverage GaugeTile. Extracted from the View so null can be tested
// directly and does not fall through to 'danger' (the false-danger regression on failed reads).
export function trdGaugeIntent(pct) {
  if (pct == null) return 'neutral';
  return pct >= 90 ? 'success' : pct >= 70 ? 'warning' : 'danger';
}

// Count tiles: Total / Pending / Post-mortems / TRD-missing (TRD gaps flagged danger).
// null fields (from a failed count read) render "—" with neutral intent, not a fabricated 0.
export function countTiles(data) {
  const d = data || {};
  const trd = d.trdMissing ?? null;
  const total = d.total ?? null;
  const pending = d.pending ?? null;
  const postmortems = d.postmortems ?? null;
  return [
    { value: total == null ? '—' : String(total), label: 'Total' },
    { value: pending == null ? '—' : String(pending), label: 'Pending' },
    { value: postmortems == null ? '—' : String(postmortems), label: 'Post-mortems' },
    { value: trd == null ? '—' : String(trd), label: 'TRD missing', intent: trd != null && trd > 0 ? 'danger' : 'neutral' },
  ];
}
