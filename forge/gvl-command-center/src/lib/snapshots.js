// Pure rolling-snapshot series store. No @forge/*, no Date.now() — the snapshot date is
// always injected by the caller. The store is a plain object: { [metricId]: [{date, value}] }.
// Used by src/snapshotservice.js to accrue point-in-time metric history in storage:app.

export const DEFAULT_MAX_POINTS = 90;

// Append one day's reading, returning a NEW store (never mutates the input). `reading` is
// { [metricId]: value }; `isoDate` is the snapshot date (typically 'YYYY-MM-DD'). Per metric:
// a non-number / non-finite value is skipped (fail-closed — a failed fetch neither writes a
// point nor overwrites a prior good one); a point whose date already exists is REPLACED
// (idempotent same-day re-run), else appended; the series is trimmed to its most recent
// `maxPoints`. Callers supply dates in non-decreasing order (the glue always passes "today").
export function appendReading(store, reading, isoDate, maxPoints = DEFAULT_MAX_POINTS) {
  const next = {};
  for (const id of Object.keys(store || {})) {
    next[id] = Array.isArray(store[id]) ? store[id].slice() : [];
  }
  for (const id of Object.keys(reading || {})) {
    const value = reading[id];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const series = (next[id] || []).filter((p) => p.date !== isoDate);
    series.push({ date: isoDate, value });
    next[id] = series.slice(-maxPoints);
  }
  return next;
}

// Read one metric's series (chronological), as a copy. Returns [] when absent.
export function getSeries(store, metricId) {
  return store && Array.isArray(store[metricId]) ? store[metricId].slice() : [];
}
