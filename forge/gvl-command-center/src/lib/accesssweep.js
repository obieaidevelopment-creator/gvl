// Pure classifier for the gap-detection & reconciliation sweep (spec §5.7/D13).
// Given the restrictable issues and the set of groups that exist, split them into
// coverage gaps (fail-open leaks), drift (wrong group), and missing groups
// (in-use projectIDs with no ugvl-access-* group yet). No @forge/* — unit-tested.
import { groupForProjectId, RESTRICTED_LEVEL_NAME } from './accessmodel';

export function classifyAccessTagging(issues, knownGroups) {
  const known = new Set(knownGroups || []);
  const coverageGaps = [];
  const drift = [];
  const missingGroups = new Set();

  for (const it of issues || []) {
    const expected = groupForProjectId(it.projectId);
    if (!expected) continue; // no projectID -> fail-open, not a gap
    if (!known.has(expected)) missingGroups.add(expected);

    const levelOk = it.securityLevelName === RESTRICTED_LEVEL_NAME;
    if (!levelOk || !it.accessGroup) {
      coverageGaps.push({
        key: it.key, projectId: it.projectId, expected,
        securityLevelName: it.securityLevelName || null, accessGroup: it.accessGroup || null,
      });
    } else if (it.accessGroup !== expected) {
      drift.push({ key: it.key, projectId: it.projectId, expected, accessGroup: it.accessGroup });
    }
  }
  return { coverageGaps, drift, missingGroups: [...missingGroups] };
}
