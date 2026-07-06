// Pure validation for the custom-dashboards storage payload (SP-3, T-040).
// No I/O — safe to unit-test without mocking @forge/api.
//
// Known gadget module keys: match the manifest.yml jira:dashboardGadget keys
// and the GADGET_CATALOG (static/command-center/src/console/gadgetCatalog.js).
// If a new gadget is added, add its key here + to gadgetCatalog.js.
export const KNOWN_GADGET_KEYS = new Set([
  'gvl-delivery',
  'gvl-throughput',
  'gvl-quality',
  'gvl-hours',
  'gvl-flow',
  'gvl-ccb',
  'gvl-sle',
  'gvl-abandoned',
  'gvl-metric-tile',
  'gvl-chart',
  'gvl-issue-list',
  'gvl-controller',
  'gvl-report',  // T-043: engine preset tiles admin-composed via the composer
]);

// Size caps — defense-in-depth against oversized payloads reaching storage.set.
// Forge per-key storage limits are finite; an uncapped admin payload can throw
// an unhandled rejection. These caps are generous (well above realistic usage).
const MAX_DASHBOARDS  = 50;
const MAX_GADGETS     = 50;
const MAX_ID_LENGTH   = 200;
const MAX_NAME_LENGTH = 200;

// Validate the `dashboards` array before persisting to storage:app.
// `dashboards` is untrusted caller input — never persist without validating.
//
// Returns { ok:true } on success, or { ok:false, error: <string> } describing
// the first malformed element.
//
// Shape required:
//   dashboards: Array<{
//     id:       non-empty string (≤ 200 chars)
//     name:     non-empty string (≤ 200 chars)
//     gadgets:  Array<{ key: KNOWN_GADGET_KEYS, config: plain object }> (≤ 50 per dashboard)
//   }>
//
// An empty dashboards array is valid (user has deleted all dashboards).
export function validateCustomDashboards(dashboards) {
  if (!Array.isArray(dashboards)) {
    return { ok: false, error: 'dashboards must be an array' };
  }
  if (dashboards.length > MAX_DASHBOARDS) {
    return { ok: false, error: `too many dashboards: ${dashboards.length} (max ${MAX_DASHBOARDS})` };
  }
  for (let i = 0; i < dashboards.length; i++) {
    const d = dashboards[i];
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
      return { ok: false, error: `dashboard[${i}]: must be a plain object` };
    }
    if (typeof d.id !== 'string' || !d.id.trim()) {
      return { ok: false, error: `dashboard[${i}]: id must be a non-empty string` };
    }
    if (d.id.length > MAX_ID_LENGTH) {
      return { ok: false, error: `dashboard[${i}]: id too long (${d.id.length} chars, max ${MAX_ID_LENGTH})` };
    }
    if (typeof d.name !== 'string' || !d.name.trim()) {
      return { ok: false, error: `dashboard[${i}]: name must be a non-empty string` };
    }
    if (d.name.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `dashboard[${i}]: name too long (${d.name.length} chars, max ${MAX_NAME_LENGTH})` };
    }
    if (!Array.isArray(d.gadgets)) {
      return { ok: false, error: `dashboard[${i}]: gadgets must be an array` };
    }
    if (d.gadgets.length > MAX_GADGETS) {
      return { ok: false, error: `dashboard[${i}]: too many gadgets: ${d.gadgets.length} (max ${MAX_GADGETS})` };
    }
    for (let j = 0; j < d.gadgets.length; j++) {
      const g = d.gadgets[j];
      if (!g || typeof g !== 'object' || Array.isArray(g)) {
        return { ok: false, error: `dashboard[${i}].gadgets[${j}]: must be a plain object` };
      }
      if (typeof g.key !== 'string' || !KNOWN_GADGET_KEYS.has(g.key)) {
        return { ok: false, error: `dashboard[${i}].gadgets[${j}]: unknown gadget key "${g.key}"` };
      }
      if (!g.config || typeof g.config !== 'object' || Array.isArray(g.config)) {
        return { ok: false, error: `dashboard[${i}].gadgets[${j}]: config must be a non-null plain object` };
      }
    }
  }
  return { ok: true };
}
