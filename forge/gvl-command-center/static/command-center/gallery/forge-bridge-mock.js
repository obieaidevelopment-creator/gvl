// Gallery stand-in for @forge/bridge (spec §7). vite.gallery.config.js aliases '@forge/bridge'
// to this module, so the REAL components render outside Forge with static fixtures.
//
// invoke(name, payload) dispatches to gallery/fixtures.js by resolver name and honours each
// resolver's REAL envelope discipline (traced from the backend + the frontend hooks):
//   - listMetrics            → BARE array (useListMetrics: r && !r.error, Array.isArray(r))
//   - getData / getAutomation → BARE object, no `ok` (getData fan-out / Operationsmay check !r.error)
//   - everything else        → { ok:true, ... } (useResolver / useMetric / useIssues gate on r.ok)
// A name with no fixture resolves to { ok:false, error } so a gap surfaces honestly (not a hang).
import * as fixtures from './fixtures.js';

const COMPOSITES = new Set([
  'getDeliveryGadget', 'getThroughputGadget', 'getQualityGadget',
  'getHoursGadget', 'getFlowGadget', 'getCcbGadget', 'getSleGadget',
]);

export function invoke(name, payload) {
  const p = payload || {};
  let result;
  switch (name) {
    // --- bare (no ok wrapper) ---
    case 'getData':
      result = fixtures.getData;
      break;
    case 'getAutomation':
      result = fixtures.automation;
      break;
    case 'listMetrics':
      result = fixtures.listMetrics;
      break;

    // --- keyed by metricId ---
    case 'getMetric': {
      const base = fixtures.metrics[p.metricId];
      // T-048 Slice 1: Dev Manager "Delivery health" fires 5 module-scoped on-time-pct calls —
      // override value/band per module so the RAG ring/legend shows real variety, not one flat
      // band repeated 5x (mirrors the pinned mockup's 2/2/1 worked example).
      const moduleOverride = p.metricId === 'on-time-pct' && p.filters && p.filters.module
        ? fixtures.onTimeByModule[p.filters.module]
        : null;
      result = base
        ? (moduleOverride ? { ...base, ...moduleOverride } : base)
        : { ok: false, error: `gallery mock: no metric fixture for "${p.metricId}"` };
      break;
    }
    case 'getSnapshots':
      result = fixtures.snapshots[p.metricId]
        || { ok: true, metricId: p.metricId, points: [], count: 0 };
      break;

    // --- ok-wrapped singletons ---
    case 'getIssues':
      result = fixtures.issues;
      break;
    case 'getGlobalFilter':
      result = fixtures.globalFilter;
      break;
    case 'setGlobalFilter':
      result = fixtures.setGlobalFilter;
      break;
    case 'getAbandonedWork':
      result = fixtures.abandoned;
      break;
    // SP-3 (T-040 stage ①): custom-dashboards read resolver.
    case 'getCustomDashboards':
      result = fixtures.getCustomDashboards;
      break;
    // SP-3 (T-040 stage ②): custom-dashboards write resolver — log + return ok:true so
    // the DashboardComposer's Save button closes the panel in the gallery without an error.
    case 'saveCustomDashboards':
      // eslint-disable-next-line no-console
      console.log('[gallery] saveCustomDashboards', payload);
      result = { ok: true };
      break;
    // T-041 P1 Task 3: saved-filter picker for the KPI/Metric Edit scope selector.
    case 'listJiraFilters':
      result = fixtures.listJiraFilters;
      break;
    // T-042 P1 Stage 2: generic Report gadget. runReport keys the envelope on the reportDef;
    // listFields backs the builder's Measure/Group-by field pickers.
    case 'runReport':
      result = fixtures.runReport(p.reportDef);
      break;
    case 'listFields':
      result = fixtures.listFields;
      break;

    default:
      if (COMPOSITES.has(name)) {
        result = fixtures.composites[name];
      } else {
        result = { ok: false, error: `gallery mock: no fixture for resolver "${name}"` };
      }
  }
  return Promise.resolve(result);
}

// Representative gadget context (only the shapes gadgets/main.jsx reads). The gallery renders
// Views/Edits directly with explicit config props, so this is mostly for completeness/parity.
const context = {
  localId: 'gallery',
  cloudId: 'gallery-cloud',
  moduleKey: 'gvl-command-center',
  siteUrl: 'https://globalvetlink-sandbox.atlassian.net',
  extension: {
    type: 'jira:dashboardGadget',
    entryPoint: 'view',
    key: 'gvl-delivery',
    gadgetConfiguration: {},
  },
  theme: { colorMode: 'light' },
};

// view — getContext/submit/close are the surface the gadget entry + Edit panels touch.
// submit/close resolve to a no-op so the Edit "Save" buttons don't throw in the gallery.
export const view = {
  getContext: () => Promise.resolve(context),
  submit: (data) => {
    // eslint-disable-next-line no-console
    console.log('[gallery] view.submit', data);
    return Promise.resolve();
  },
  close: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
  theme: {
    enable: () => Promise.resolve(),
  },
};

// router.open — Views call this on drill-down clicks; no-op + log in the gallery.
export const router = {
  open: (url) => {
    // eslint-disable-next-line no-console
    console.log('[gallery] router.open', url);
    return Promise.resolve();
  },
  navigate: (url) => {
    // eslint-disable-next-line no-console
    console.log('[gallery] router.navigate', url);
    return Promise.resolve();
  },
  reload: () => Promise.resolve(),
};

// Standalone getContext export (spec §7 lists getContext among the mock's exports).
export const getContext = view.getContext;

// events / requestJira are unused by the console + gadgets, but exported as inert stubs so any
// incidental import resolves rather than crashing the build.
export const events = {
  on: () => ({ unsubscribe: () => {} }),
  emit: () => Promise.resolve(),
};
export function requestJira() {
  return Promise.reject(new Error('gallery mock: requestJira is not available offline'));
}

export default { invoke, view, router, getContext, events, requestJira };
