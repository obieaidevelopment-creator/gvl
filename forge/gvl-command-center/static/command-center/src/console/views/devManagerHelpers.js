// Pure view-layer helpers for DevManagerView (T-048 Slice 1 — top-strip KPIs).
// No @forge/* deps — composes results already fetched via useMetric/useResolver.
// Honest-null convention (T-027/029/030): a missing/degraded input yields a null count
// or a noData flag, never a fabricated 0/band.

// Map the registry's direction-aware band('good'|'amber'|'bad'|null) onto the
// PaceStatus status enum ('on-track'|'at-risk'|'behind'). Unknown/absent band -> null
// (never a fabricated status).
const RAG_STATUS = { good: 'on-track', amber: 'at-risk', bad: 'behind' };

export function classifyDeliveryBand(band) {
  return RAG_STATUS[band] || null;
}

// Tally a per-module { module, band } array (5x on-time-pct calls, one per module) into
// RAG counts for the Delivery-health ring/legend. `total` counts only the modules that
// actually banded (excludes noData) — the ring's denominator is "modules with a live
// reading", not "modules configured", so a read failure never silently dilutes the ring.
export function aggregateDeliveryHealth(results) {
  const counts = { onTrack: 0, atRisk: 0, behind: 0, noData: 0 };
  for (const r of results || []) {
    const status = classifyDeliveryBand(r && r.band);
    if (status === 'on-track') counts.onTrack += 1;
    else if (status === 'at-risk') counts.atRisk += 1;
    else if (status === 'behind') counts.behind += 1;
    else counts.noData += 1;
  }
  return { ...counts, total: counts.onTrack + counts.atRisk + counts.behind };
}

// Two conic-gradient breakpoints (percent-of-circle) for the Delivery-health RAG ring — the
// view composes the actual token() colours; this stays a pure, testable percentage calc.
// null when there is no banded data (a real "no readings yet" state, not a fabricated ring).
export function ringStops(deliveryHealth) {
  const { onTrack = 0, atRisk = 0, behind = 0, total = 0 } = deliveryHealth || {};
  if (!total) return null;
  const onTrackEndPct = Math.round((onTrack / total) * 100);
  const atRiskEndPct = Math.round(((onTrack + atRisk) / total) * 100);
  return { onTrackEndPct, atRiskEndPct };
}

const DAY_MS = 86400000;

function toUTCms(s) {
  if (typeof s !== 'string') return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUTCms(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// Compute the immediately-preceding window of the same (inclusive) length as `dateRange`,
// for a "vs prior period" comparison via a second call to the SAME existing registry
// metric (zero new resolver/read). Returns null when there is no window ("all time" —
// a prior-period comparison is meaningless without a bounded current window, mirroring
// D-020's date-window semantics) or when the input is malformed.
export function computePriorWindow(dateRange) {
  if (!dateRange || typeof dateRange !== 'object') return null;
  const startMs = toUTCms(dateRange.start);
  const endMs = toUTCms(dateRange.end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) return null;
  const lengthDays = Math.round((endMs - startMs) / DAY_MS) + 1;
  const priorEndMs = startMs - DAY_MS;
  const priorStartMs = priorEndMs - (lengthDays - 1) * DAY_MS;
  return { start: fromUTCms(priorStartMs), end: fromUTCms(priorEndMs) };
}

// Real signal names behind "Attention needed" (D-019 abandoned-work governance signals),
// reused verbatim from the existing getAbandonedWork resolver (same seam as Home's "Needs
// attention" panel) — NOT the mockup's literal blocked/aging/duedate/failed-QA composite,
// which has no zero-new-read seam today (see this task's open_questions).
const SCENARIO_LABEL = {
  S1: 'Orphaned (unassigned, stale)',
  S2: 'Closed-parent, open child',
  S3: 'Aged open bug',
  S4: 'Stuck in Resolved',
  S5: 'Owner deactivated',
  S6: 'Stale aging WIP',
};
const SCENARIO_ORDER = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

// Compose the "Attention needed" top-strip tile from the getAbandonedWork payload
// (identical resolver/shape HomeView already consumes). When a module is selected, the
// count/breakdown are recomputed from the already-fetched item list (client-side filter —
// no new read) since the org-wide totalFlagged/scenarioCounts aren't module-dimensioned.
// A degraded/absent snapshot -> noData (never a fabricated 0); a real empty result -> a
// genuine 0.
export function attentionNeeded(data, module) {
  if (!data || data.degraded) return { count: null, breakdown: [], noData: true };

  const items = Array.isArray(data.items) ? data.items : [];

  if (module) {
    const filtered = items.filter((it) => it && it.module === module);
    const tally = {};
    for (const it of filtered) {
      for (const s of it.scenarios || []) tally[s] = (tally[s] || 0) + 1;
    }
    const breakdown = SCENARIO_ORDER
      .filter((s) => tally[s])
      .map((s) => ({ code: s, label: SCENARIO_LABEL[s], count: tally[s] }));
    return { count: filtered.length, breakdown, noData: false };
  }

  const scenarioCounts = data.scenarioCounts || {};
  const breakdown = SCENARIO_ORDER
    .filter((s) => scenarioCounts[s])
    .map((s) => ({ code: s, label: SCENARIO_LABEL[s], count: scenarioCounts[s] }));
  return {
    count: Number.isFinite(data.totalFlagged) ? data.totalFlagged : null,
    breakdown,
    noData: false,
  };
}
