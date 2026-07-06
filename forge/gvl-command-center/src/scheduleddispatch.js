// T-053 follow-on: Forge caps scheduledTrigger modules at 5, and the manifest had grown to 6
// (gvl-daily-reconcile, gvl-daily-snapshot, gvl-flow-aging, gvl-flow-sla, gvl-abandoned-
// detection, gvl-daily-rollup) — deploy blocked. The four DAY-cadence triggers (reconcile,
// snapshot, flow-aging, rollup) are consolidated into ONE scheduledTrigger (manifest: gvl-daily)
// dispatched from here; gvl-flow-sla (hour) and gvl-abandoned-detection (week) are untouched —
// they run on a different cadence and stay their own modules. Net: 6 modules -> 3.
//
// Each job's own logic/cadence is UNCHANGED — it still runs once a day, computed the same way.
// Only the plumbing changed: one Forge scheduled invocation a day now fans out to all four in
// sequence via runIsolated (src/lib/dispatch.js), instead of Forge firing four separate
// invocations. Error isolation: one job throwing is caught and recorded, and does NOT prevent
// the remaining daily jobs from running (see src/lib/dispatch.js for the tested mechanism).
//
// Untested by convention (glue only — same as automation.js/snapshotservice.js/
// rollupservice.js); the fan-out/error-isolation mechanism itself is unit-tested in
// src/lib/dispatch.test.js.
import { runReconcile } from './automation';
import { runSnapshot } from './snapshotservice';
import { runAgingSweep } from './flowservice';
import { runRollup } from './rollupservice';
import { runIsolated } from './lib/dispatch';

// scheduledTrigger handler (manifest: gvl-daily). Order mirrors the pre-consolidation
// declaration order (reconcile, snapshot, flow-aging, rollup).
export async function scheduledDaily() {
  return runIsolated([
    { name: 'reconcile', fn: () => runReconcile() },
    { name: 'snapshot', fn: () => runSnapshot() },
    { name: 'flowAging', fn: () => runAgingSweep() },
    { name: 'rollup', fn: () => runRollup() },
  ]);
}
