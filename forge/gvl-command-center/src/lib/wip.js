// WIP-limit + tunable surfacing to the native board layer (spec §4 "expose config
// values (SLA/aging/WIP) to native automation/boards"). Native automation can't read
// Forge storage, so the app publishes the board-relevant tunables as a project
// property the native layer can read. Pure value-builders only — no @forge/*.

// Project-property key the native board / automation reads.
export const FLOW_PROPERTY_KEY = 'gvl.flow.config';

// Configured WIP limit for a status; 0 = no limit (also the default for unconfigured).
export function wipLimitFor(config, status) {
  const wip = (config && config.wip) || {};
  const v = wip[status];
  return Number.isInteger(v) && v > 0 ? v : 0;
}

// The value published to FLOW_PROPERTY_KEY: just the board-relevant tunables (wip/sla/
// aging), not the full tier policy. `now` is injected for testability.
export function buildFlowConfigProperty(config, now = new Date().toISOString()) {
  const c = config || {};
  return {
    wip: { ...(c.wip || {}) },
    sla: { ...(c.sla || {}) },
    aging: { ...(c.aging || {}) },
    updatedAt: now,
    source: 'gvl-flow',
  };
}
