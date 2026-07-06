// Daily KPI snapshot service: runs the registry's trend:'snapshot' metrics through the
// metric executor and accrues their values into a rolling per-metric series in storage:app,
// so point-in-time ratios (and other snapshot-tagged metrics) get history from go-live
// forward. Thin @forge/api glue over the pure lib/snapshots series logic — kept out of lib/
// because it touches storage. Untested by design (same convention as config.js/metricservice.js).
import { storage } from '@forge/api';
import { getMetric } from './metricservice';
import { snapshotMetricIds, getMetricDef } from './lib/registry';
import { appendReading, getSeries } from './lib/snapshots';

const SNAPSHOTS_KEY = 'snapshots:series';

// Capture one daily reading for every trend:'snapshot' metric and persist the updated series.
// nowIso is injected for testability; defaults to the real clock. Day-granularity dedup: the
// stored point's date is the calendar day, so a same-day re-run replaces rather than duplicates.
export async function runSnapshot(nowIso = new Date().toISOString()) {
  const date = nowIso.slice(0, 10); // YYYY-MM-DD
  const reading = {};
  const captured = [];
  const skipped = [];
  for (const id of snapshotMetricIds()) {
    const r = await getMetric(id);
    const value = r && r.ok ? r.value : null;
    if (typeof value === 'number' && Number.isFinite(value)) {
      reading[id] = value;
      captured.push({ id, value });
    } else {
      skipped.push(id);
    }
  }
  const store = (await storage.get(SNAPSHOTS_KEY)) || {};
  const next = appendReading(store, reading, date);
  await storage.set(SNAPSHOTS_KEY, next);
  return { date, captured, skipped };
}

// Resolver read endpoint: one metric's accrued series + its registry metadata for charting.
export async function getSnapshots(metricId) {
  const def = getMetricDef(metricId);
  if (!def) return { ok: false, error: `unknown metric: ${metricId}` };
  const store = (await storage.get(SNAPSHOTS_KEY)) || {};
  const points = getSeries(store, metricId);
  return {
    ok: true,
    metricId,
    name: def.name,
    unit: def.unit,
    direction: def.direction ?? null,
    thresholds: def.thresholds ?? null,
    target: def.target ?? null,
    points,
    count: points.length,
  };
}
