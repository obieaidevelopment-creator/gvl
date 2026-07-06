// Pure transforms for the SLE flagship gadget — no @forge/* imports.

// Default SLE target — a Q-011 stakeholder placeholder shipped as a sensible default and
// overridable via the Edit config. Mirrors src/lib/metrics/sle.js SLE_DEFAULT (frontend copy,
// per the gadget convention of not importing across the backend boundary).
export const SLE_DEFAULT_TARGET = { targetDays: 14, targetPct: 85 };

// Resolve the {targetDays,targetPct} the View forwards to the resolver, from gadget config.
// Non-positive / missing values fall back to the documented default.
export function targetFromConfig(config) {
  const c = config || {};
  const pos = (v, d) => (Number(v) > 0 ? Number(v) : d);
  return {
    targetDays: pos(c.targetDays, SLE_DEFAULT_TARGET.targetDays),
    targetPct: pos(c.targetPct, SLE_DEFAULT_TARGET.targetPct),
  };
}

// Map the SLE met flag (true / false / null) to a design-system intent.
export function sleIntent(met) {
  if (met === true) return 'success';
  if (met === false) return 'danger';
  return 'neutral';
}

// p50 / p85 / p95 StatGrid tiles. A null percentile (empty population) renders as an em-dash —
// NEVER 0d, so an empty cycle-time history can't masquerade as a confident 0-day percentile.
export function percentileTiles(data) {
  const d = data || {};
  const day = (v) => (v == null ? '—' : `${v}d`);
  return [
    { value: day(d.p50), label: 'Median (p50)' },
    { value: day(d.p85), label: 'p85' },
    { value: day(d.p95), label: 'p95' },
  ];
}

// One-line commitment sentence: "X% of completed items finish within Z days (target N days)."
// Empty when there is no data (commitmentDays null) so nothing false is shown.
export function commitmentLabel(data) {
  const d = data || {};
  if (d.commitmentDays == null) return '';
  return `${d.targetPct}% of completed items finish within ${d.commitmentDays} days (target ${d.targetDays} days).`;
}
