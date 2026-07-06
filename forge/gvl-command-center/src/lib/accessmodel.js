// Pure JS mirror of jira-admin-tools/access_model.py — the access-model naming
// convention (D3) and managed-group allowlist (D11). Kept pure so the sweep
// classifier can be unit-tested under the node Vitest harness. No @forge/* here.

export const ALL_ACCESS_GROUP = 'ugvl-all-access';
export const RESTRICTED_LEVEL_NAME = 'Project Restricted';
export const ACCESS_GROUP_FIELD_NAME = 'Access Group';
export const MODULES = ['CVI', 'MVL', 'PTF', 'EIA', 'VFD'];

// ugvl-access-<projectID>, or null when there's no projectID (fail-open, D7).
export function groupForProjectId(projectId) {
  const pid = (projectId == null ? '' : String(projectId)).trim();
  return pid ? `ugvl-access-${pid}` : null;
}

// True only for a per-project group or the all-access group (D11).
export function isManagedGroup(name) {
  if (!name) return false;
  const n = String(name).trim();
  return n === ALL_ACCESS_GROUP || /^ugvl-access-.+$/.test(n);
}
