// Pure transforms for the Flow flagship gadget — no @forge/* imports.

const STATUS_INTENT = { 'To Do': 'neutral', 'In Progress': 'warning', Done: 'success' };
const AGING_ORDER = ['<7d', '7–14d', '14–30d', '30d+'];

// Status distribution → intent-coloured StatGrid tiles.
// null value (failed count read) renders "—" rather than fabricating "0".
// Category-based intent (status colour) is preserved regardless of value nullability,
// because it encodes status type, not a count band — "—" with a category colour is not
// a false-danger signal.
export function statusTiles(statusDist) {
  return (statusDist || []).map((s) => ({
    value: s.value == null ? '—' : String(s.value),
    label: s.name,
    intent: STATUS_INTENT[s.name] || 'neutral',
  }));
}

// aging-wip series → recharts bar data, enforcing canonical bucket order (zeros kept).
export function agingBars(value) {
  if (!value || !value.length) return [];
  const map = Object.fromEntries(value.map((v) => [v.bucket, v.count]));
  return AGING_ORDER.filter((k) => k in map).map((k) => ({ bucket: k, count: map[k] }));
}

// Count of in-progress items stalled 30+ days in their current status (the "blink stalled" signal).
export function stalledCount(value) {
  const row = (value || []).find((v) => v.bucket === '30d+');
  return row ? row.count : 0;
}
