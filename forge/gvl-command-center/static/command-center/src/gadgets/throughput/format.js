// Pure transforms for the Throughput flagship gadget — no @forge/* imports.

// Created-vs-resolved per-year series → bar data, dropping years with no activity.
// null counts are preserved (not coerced to 0) so recharts shows a gap rather than
// a false 0-height bar. Years where all known counts are zero/null are dropped.
export function yearBars(byYear) {
  return (byYear || [])
    .filter((b) => (b.created ?? 0) + (b.resolved ?? 0) > 0)
    .map((b) => ({ year: b.year, created: b.created ?? null, resolved: b.resolved ?? null }));
}

// Story-points-by-module → DataList items (done / total pts), dropping modules with no points.
// null done (failed count read) renders "—" rather than fabricating "0".
export function moduleItems(spByModule) {
  return (spByModule || [])
    .filter((m) => (m.sp ?? 0) > 0)
    .map((m) => ({
      key: m.module,
      primary: m.module,
      secondary: `${m.done == null ? '—' : m.done} / ${m.sp ?? 0} pts done`,
    }));
}
