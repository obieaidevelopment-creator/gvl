// Build the additive {module?, dateRange?} filter object the registry metrics consume, from
// the dashboard-wide global filter. Returns undefined when neither is set — so a module-aware
// metric gets exactly {module}, a date-aware metric gets {dateRange}, and metrics that consume
// neither ignore the extras at the registry sink. Mirrors the inline glue in the existing
// MetricTile/Chart gadgets, factored out so the flagship gadgets share one forwarding path.
export function toFilters(filter) {
  if (!filter || (!filter.module && !filter.dateRange)) return undefined;
  const out = {};
  if (filter.module) out.module = filter.module;
  if (filter.dateRange) out.dateRange = filter.dateRange;
  return out;
}
