// Pure classifiers for the aging-sweep and SLA-nudge executors (spec §2/§3). The glue
// (src/flowservice.js) runs the JQL and applies the comments/labels; this module decides
// WHICH issues get nudged, staled, notified or escalated. No @forge/*.

// Jira labels can't contain spaces, so the human "Stale – review" concept is carried as
// this token label. A stale item is LABELLED + nudged only — there is no auto-close
// transition (T-022b/Q-008); a human decides whether to close it.
export const STALE_LABEL = 'stale-review';

const DAY = 86400000;
const HOUR = 3600000;

// Split idle issues into nudge (idle >= nudgeDays, < staleDays) and stale
// (idle >= staleDays). Issues already carrying STALE_LABEL are left alone (idempotent).
// Each issue: { key, updated: ISO, labels: string[] }.
export function classifyAging(issues, aging, nowMs) {
  const nudge = [];
  const stale = [];
  const nudgeDays = aging.nudgeDays;
  const staleDays = aging.staleDays;
  for (const it of issues || []) {
    const t = it && it.updated ? Date.parse(it.updated) : NaN;
    if (Number.isNaN(t)) continue;
    const idleDays = Math.floor((nowMs - t) / DAY);
    const alreadyStale = Array.isArray(it.labels) && it.labels.includes(STALE_LABEL);
    if (idleDays >= staleDays) {
      if (!alreadyStale) stale.push({ key: it.key, idleDays });
    } else if (idleDays >= nudgeDays) {
      nudge.push({ key: it.key, idleDays });
    }
  }
  return { nudge, stale };
}

// Split currently-waiting issues into notify (entered, under SLA) and escalate
// (waited >= approvalHours). Each issue: { key, enteredAt: ISO }.
export function classifySla(issues, sla, nowMs) {
  const notify = [];
  const escalate = [];
  const limit = sla.approvalHours;
  for (const it of issues || []) {
    const t = it && it.enteredAt ? Date.parse(it.enteredAt) : nowMs; // missing -> just entered
    const waitedHours = Math.max(0, (nowMs - t) / HOUR);
    if (waitedHours >= limit) escalate.push({ key: it.key, waitedHours });
    else notify.push({ key: it.key, waitedHours });
  }
  return { notify, escalate };
}

// Choose a workflow transition by preferred name (case-insensitive), honoring the
// order of `names`. Returns the transition object or null. transitions: [{id,name}].
// RETAINED, NOT CURRENTLY WIRED: the aging sweep's auto-close was removed (T-022b), so no
// glue calls this today. Kept as a tested pure helper for a future, gate-safe transition
// selector (e.g. an opt-in Proposed→Cancel for pre-work items).
export function pickTransition(transitions, names) {
  const list = Array.isArray(transitions) ? transitions : [];
  for (const want of names || []) {
    const hit = list.find((t) => t && typeof t.name === 'string' && t.name.toLowerCase() === String(want).toLowerCase());
    if (hit) return hit;
  }
  return null;
}

// Keys not already in the seen list (dedup so executors act once per issue).
export function filterUnseen(keys, seen) {
  const s = new Set(seen || []);
  return (keys || []).filter((k) => !s.has(k));
}
