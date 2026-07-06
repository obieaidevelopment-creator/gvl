// Pure transforms for the Delivery flagship gadget — no @forge/* imports.

// Map a registry band to a design-system intent (local copy, per the gadget convention of
// not creating cross-gadget deps).
const BAND_INTENT = { good: 'success', amber: 'warning', bad: 'danger' };
export function bandIntent(band) {
  return BAND_INTENT[band] || 'neutral';
}

// Target flag for the hero — mirrors the mock On-time gadget's "3 pts below target" / "On target"
// lozenge. A good band reads "On target" (success); an amber/bad band reads "N pts below target"
// with the band's intent (falling back to a generic "Below target" when no target is set). A
// neutral/unknown band, or an absent value, yields no flag (null) — never a fabricated status.
export function deliveryTargetFlag(metric) {
  if (!metric || metric.value == null) return null;
  const band = metric.band;
  if (band === 'good') return { text: 'On target', intent: 'success' };
  if (band === 'amber' || band === 'bad') {
    const intent = bandIntent(band);
    if (metric.target == null) return { text: 'Below target', intent };
    const pts = Math.max(0, Math.round(metric.target - metric.value));
    return { text: `${pts} pts below target`, intent };
  }
  return null;
}

// Derive the on-time / slipped / median-slip StatGrid tiles from the composite payload.
export function deliveryStats(data) {
  const d = data || {};
  return [
    { value: String(d.onTime ?? 0), label: 'On time' },
    { value: String(d.slipped ?? 0), label: 'Slipped', intent: (d.slipped ?? 0) > 0 ? 'danger' : 'neutral' },
    { value: `${d.slipMedian ?? 0}d`, label: 'Median slip' },
  ];
}
