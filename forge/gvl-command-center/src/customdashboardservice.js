// Custom-dashboard storage: read/write the shared custom-dashboards list to Forge
// App Storage. Glue only — business logic (validation) lives in src/lib/customdashboards.js.
// T-043 Slice 2: PRESET_DASHBOARDS are merged FRESH on every read (code is source of truth)
// and filtered OUT before every write (presets are never persisted to storage).
import { storage } from '@forge/api';
import { validateCustomDashboards } from './lib/customdashboards';
import { PRESET_DASHBOARDS, PRESET_DASHBOARD_IDS } from './lib/roledashboards';

const STORAGE_KEY = 'custom-dashboards';

// Read the stored custom dashboards. Presets are prepended so they appear first in the
// view; stored (admin-created) dashboards follow. Presets are code-trusted — they do NOT
// go through validateCustomDashboards on the read path.
export async function getCustomDashboards() {
  const stored = await storage.get(STORAGE_KEY);
  const adminDashboards = (stored && stored.dashboards) || [];
  return { ok: true, dashboards: [...PRESET_DASHBOARDS, ...adminDashboards] };
}

// Validate and persist a new dashboards array. Returns { ok:false, error } on a malformed
// payload — never persists untrusted input. The adminOnly guard in index.js ensures only
// Jira admins can invoke this; the validation here is a second, independent line of defence.
// storage.set is wrapped in try/catch: Forge per-key storage limits can throw if the payload
// is unexpectedly large; we surface {ok:false,error:'save-failed'} rather than an unhandled
// rejection so the caller always gets a structured result.
//
// Preset filter: presets are stripped FIRST (before validation) so that:
//   (a) the MAX_DASHBOARDS cap applies to stored dashboards only,
//   (b) a preset can never accidentally trip validation,
//   (c) a save can never freeze preset content into storage.
export async function saveCustomDashboards(dashboards) {
  // Strip presets — filter by id membership OR by the preset flag (belt + braces).
  const adminDashboards = Array.isArray(dashboards)
    ? dashboards.filter((d) => !(d && (PRESET_DASHBOARD_IDS.has(d.id) || d.preset === true)))
    : dashboards;
  const v = validateCustomDashboards(adminDashboards);
  if (!v.ok) return { ok: false, error: v.error };
  try {
    await storage.set(STORAGE_KEY, { dashboards: adminDashboards });
  } catch {
    return { ok: false, error: 'save-failed' };
  }
  return { ok: true };
}
