// Flow control-plane glue (spec §4): storage-backed flow config, the issue-event
// tier-stamp trigger, the aging-sweep + SLA-nudge scheduled executors, and the
// WIP/config surfacing to the native board layer. Thin @forge/api wiring over the
// pure logic in src/lib/{flowconfig,tierengine,flowfields,flowsweep}. Untested-by-
// convention glue; the decisions it makes are unit-tested in those pure modules and
// the handler payloads are asserted here-adjacent with @forge/api + ./lib mocked.
import { storage, route } from '@forge/api';
import { jira, searchJql, logEvent } from './lib';
import { getFieldMapping } from './config';
import { customfieldKey } from './lib/fieldmap';
import { mergeFlowConfig, validateFlowConfig } from './lib/flowconfig';
import { planTier } from './lib/tierengine';
import { buildEngineInput, buildStampBody } from './lib/flowfields';
import {
  classifyAging, classifySla, filterUnseen, STALE_LABEL,
} from './lib/flowsweep';
import { buildFlowConfigProperty, FLOW_PROPERTY_KEY } from './lib/wip';
import { scheduledCypressPoll } from './cypress_poll';

const FLOW_CONFIG_KEY = 'config:flow';
const SLA_SEEN_KEY = 'flow:sla:seen'; // { notified: [...keys], escalated: [...keys] }
const AGING_NUDGED_KEY = 'flow:aging:nudged'; // { [issueKey]: nudgedAtIso }
const DAY_MS = 86400000;

// --- Config store (glue over the pure flowconfig contract) ---
export async function getFlowConfig() {
  const overrides = (await storage.get(FLOW_CONFIG_KEY)) || {};
  return { overrides, effective: mergeFlowConfig(overrides) };
}

export async function saveFlowConfig(overrides) {
  const o = overrides || {};
  const { ok, errors } = validateFlowConfig(mergeFlowConfig(o));
  if (!ok) return { ok: false, errors };
  await storage.set(FLOW_CONFIG_KEY, o);
  // Re-publish the surfaced config so the native layer tracks edits.
  try { await publishFlowConfig(); } catch (e) { /* best-effort */ }
  return { ok: true, effective: mergeFlowConfig(o) };
}

// Resolve the flow field ids from the effective field map.
async function flowFieldIds() {
  const cf = (await getFieldMapping()).effective.customFields;
  return { changeTier: cf.changeTier, secImpact: cf.secImpact, reqAppr: cf.reqAppr, sp: cf.sp };
}

const mainProject = async () => (await getFieldMapping()).effective.projects.main;

const adfComment = (text) => ({
  body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
});

// --- (3) Issue-event trigger: compute + stamp Change Tier / Requires Approval ---
export async function onIssueChange(event) {
  try {
    const key = event && event.issue && (event.issue.key || event.issue.id);
    if (!key) return { action: 'skipped', reason: 'no key' };
    // Master kill-switch (T-022): while the engine is disabled the trigger does nothing
    // and touches no Jira — no read, no stamp. Checked before any API call.
    const cfg = (await getFlowConfig()).effective;
    if (!cfg.enabled) return { action: 'disabled' };
    const ids = await flowFieldIds();
    const fieldList = ['project', 'labels', 'fixVersions',
      customfieldKey(ids.changeTier), customfieldKey(ids.secImpact),
      customfieldKey(ids.reqAppr), customfieldKey(ids.sp)].join(',');
    const r = await jira('GET', route`/rest/api/3/issue/${key}?fields=${fieldList}`);
    if (!r.ok || !r.json) return { action: 'skipped', reason: `fetch ${r.status}` };
    const f = r.json.fields || {};
    const main = await mainProject();
    if (f.project && f.project.key !== main) return { action: 'skipped', reason: 'not main project' };

    const { input, currentTier, currentRequiresApproval } = buildEngineInput(f, ids);
    // isApprover: resolving the editor's approval-role in a trigger needs an actor +
    // role-membership lookup; defaulted false (conservative — see open_questions).
    const plan = planTier(input, cfg.tierPolicy, { currentTier, currentRequiresApproval, isApprover: false });

    const body = buildStampBody(plan, ids);
    if (!body) return { action: 'noop', tier: plan.effectiveTier };
    const u = await jira('PUT', route`/rest/api/3/issue/${r.json.key}?notifyUsers=false`, body);
    if (!u.ok) {
      await logEvent('flowTier', 'failed', r.json.key, `${u.status}`);
      return { action: 'failed', status: u.status };
    }
    if (plan.audit) {
      await jira('POST', route`/rest/api/3/issue/${r.json.key}/comment`, adfComment(plan.audit));
    }
    await logEvent('flowTier', 'stamped', r.json.key, `${plan.effectiveTier} (${plan.action})`);
    return { action: plan.action, tier: plan.effectiveTier, requiresApproval: plan.requiresApproval };
  } catch (e) {
    await logEvent('flowTier', 'error', null, String(e).slice(0, 120));
    return { action: 'error' };
  }
}

// --- (4a) Aging sweep: idle > nudgeDays -> nudge; > staleDays -> label "stale-review" ---
// NOTE (T-022b/Q-008): there is deliberately NO auto-close transition. The previous
// CLOSE_TRANSITION_NAMES (Done/Closed/Close/Resolve/Resolved) matched no transition in
// UGVL Workflow v2, and `Approve & Resolve` would bypass the SOC2 approval gate — so the
// path was inert and the "auto-closed" comment was false. Stale items are LABELLED + given
// a truthful nudge comment only; a human decides whether to close them.

async function addComment(key, text) {
  await jira('POST', route`/rest/api/3/issue/${key}/comment`, adfComment(text));
}

export async function runAgingSweep(nowIso = new Date().toISOString()) {
  const cfg = (await getFlowConfig()).effective;
  // Master kill-switch (T-022): disabled -> no JQL, no Jira mutations, clean no-op.
  if (!cfg.enabled) {
    await logEvent('flowAging', 'disabled', null, 'flow disabled');
    return { nudged: 0, stale: 0, disabled: true };
  }
  const main = await mainProject();
  const { nudgeDays, staleDays } = cfg.aging;
  const rows = await searchJql(
    `project = ${main} AND statusCategory != Done AND updated <= -${nudgeDays}d`,
    ['updated', 'status', 'labels', 'summary'], 1000);
  const issues = rows.map((i) => ({ key: i.key, updated: i.fields.updated, labels: i.fields.labels || [] }));
  const { nudge, stale } = classifyAging(issues, cfg.aging, Date.parse(nowIso));

  // H1: nudge ONCE per issue. Re-nudging every daily run either spams or — because a
  // nudge comment bumps `updated` — perpetually resets the idle clock so the issue
  // never reaches staleDays and the stale-labelling is starved. Dedup against a stored map.
  const nudgedMap = (await storage.get(AGING_NUDGED_KEY)) || {};
  const newNudge = nudge.filter((it) => !nudgedMap[it.key]);
  let nudged = 0;
  for (const it of newNudge) {
    try {
      await addComment(it.key, `This issue has been idle for ${it.idleDays} days (> ${nudgeDays}d). `
        + 'Please update it, move it forward, or mark it blocked.');
      nudgedMap[it.key] = nowIso; // record only on success so transient failures retry
      nudged += 1;
    } catch (e) {
      await logEvent('flowAging', 'nudge-failed', it.key, String(e).slice(0, 120));
    }
  }

  let staled = 0;
  for (const it of stale) {
    // T-022d: the label is the load-bearing, idempotent action — apply it FIRST in its own
    // try. Adding an already-present label is a no-op, and classifyAging skips items that
    // already carry STALE_LABEL, so this is safe to retry. Only on a VERIFIED-OK label do we
    // count the item, comment, and drop its nudge record; otherwise we log and skip so the
    // item stays a stale candidate and retries next run (no label-before-X ordering gap).
    // jira() does NOT throw on HTTP errors (lib.js: 403/404, and 429/5xx after retries,
    // return { ok:false }); it only rejects on a network-level failure — so we must check
    // BOTH: .ok for the dominant HTTP-error modes, and catch for the thrown/network case.
    try {
      const lp = await jira('PUT', route`/rest/api/3/issue/${it.key}?notifyUsers=false`, { update: { labels: [{ add: STALE_LABEL }] } });
      if (!lp.ok) {
        await logEvent('flowAging', 'stale-label-failed', it.key, `${lp.status}`);
        continue;
      }
    } catch (e) {
      await logEvent('flowAging', 'stale-label-failed', it.key, String(e).slice(0, 120));
      continue;
    }
    // The nudge comment is best-effort: a comment failure must NOT drop the label or
    // un-count the item (the durable label already landed). Truthful text — NOT auto-closed.
    try {
      await addComment(it.key, `Idle ${it.idleDays} days (> ${staleDays}d) — labelled "${STALE_LABEL}". `
        + 'This issue looks stale; please update, close, or re-prioritise it. Nothing was changed automatically.');
    } catch (e) {
      await logEvent('flowAging', 'stale-comment-failed', it.key, String(e).slice(0, 120));
    }
    delete nudgedMap[it.key]; // handled — drop any prior nudge record
    staled += 1;
  }

  // Prune dedup records older than staleDays (by then the issue has staled/closed or
  // genuinely re-activated and dropped out of the candidate set) to keep the map bounded.
  const nowMs = Date.parse(nowIso);
  const pruned = {};
  for (const [k, iso] of Object.entries(nudgedMap)) {
    if (nowMs - Date.parse(iso) <= staleDays * DAY_MS) pruned[k] = iso;
  }
  await storage.set(AGING_NUDGED_KEY, pruned);

  await logEvent('flowAging', 'ran', null, `nudged ${nudged}, stale ${staled}`);
  return { nudged, stale: staled };
}

// --- (4b) SLA nudge: entered Waiting Approval -> notify; past SLA -> escalate ---
export async function runSlaNudge(nowIso = new Date().toISOString()) {
  const cfg = (await getFlowConfig()).effective;
  // Master kill-switch (T-022): disabled -> no JQL, no Jira mutations, clean no-op.
  if (!cfg.enabled) {
    await logEvent('flowSla', 'disabled', null, 'flow disabled');
    return { notified: 0, escalated: 0, disabled: true };
  }
  const main = await mainProject();
  const { approvalHours, escalateTo } = cfg.sla;
  const rows = await searchJql(
    `project = ${main} AND status = "Waiting Approval"`,
    ['statuscategorychangedate', 'assignee', 'summary', 'reporter'], 1000);
  const issues = rows.map((i) => ({ key: i.key, enteredAt: i.fields.statuscategorychangedate }));
  const { notify, escalate } = classifySla(issues, cfg.sla, Date.parse(nowIso));

  const seen = (await storage.get(SLA_SEEN_KEY)) || { notified: [], escalated: [] };
  const newNotify = filterUnseen(notify.map((x) => x.key), seen.notified);
  const newEscalate = filterUnseen(escalate.map((x) => x.key), seen.escalated);

  // H3: per-issue try/continue so one throwing issue can't abort the batch; record
  // only the keys we actually acted on so transient failures retry next run.
  const notifiedOk = [];
  for (const key of newNotify) {
    try {
      await addComment(key, `Approval requested — this change is awaiting approval (SLA ${approvalHours}h).`);
      notifiedOk.push(key);
    } catch (e) {
      await logEvent('flowSla', 'notify-failed', key, String(e).slice(0, 120));
    }
  }
  const escalatedOk = [];
  for (const key of newEscalate) {
    try {
      const who = escalateTo ? ` Escalating to ${escalateTo}.` : '';
      await addComment(key, `Approval SLA breached (> ${approvalHours}h waiting).${who}`);
      escalatedOk.push(key);
    } catch (e) {
      await logEvent('flowSla', 'escalate-failed', key, String(e).slice(0, 120));
    }
  }
  await storage.set(SLA_SEEN_KEY, {
    notified: [...seen.notified, ...notifiedOk].slice(-500),
    escalated: [...seen.escalated, ...escalatedOk].slice(-500),
  });
  await logEvent('flowSla', 'ran', null, `notified ${notifiedOk.length}, escalated ${escalatedOk.length}`);
  return { notified: notifiedOk.length, escalated: escalatedOk.length };
}

// --- (6) Surface WIP/SLA/aging config to the native board layer (project property) ---
export async function publishFlowConfig(nowIso = new Date().toISOString()) {
  const cfg = (await getFlowConfig()).effective;
  const main = await mainProject();
  const value = buildFlowConfigProperty(cfg, nowIso);
  const r = await jira('PUT', route`/rest/api/3/project/${main}/properties/${FLOW_PROPERTY_KEY}`, value);
  return { ok: r.ok, status: r.status, key: FLOW_PROPERTY_KEY };
}

// --- scheduledTrigger / trigger entrypoints (manifest handlers) ---
// scheduledAging was removed (T-053 trigger-cap fix): the daily aging sweep is now dispatched
// via src/scheduleddispatch.js's scheduledDaily (manifest: gvl-daily), which calls
// runAgingSweep() directly — same function, same daily cadence, different plumbing.
export async function scheduledSla() {
  // A-02: gate the Cypress SLA-poll behind the SAME master kill-switch that makes
  // runSlaNudge/onIssueChange inert (D-008/T-022, default OFF). While the flow engine is
  // disabled the poll's external OAuth egress (cloud.cypress.io) and live Jira mutations
  // must not run — reading enabled BEFORE the poll means a config-read failure suppresses
  // it too (strictly fail-safe). The try/catch is kept so a poll failure never breaks the
  // SLA nudge, which itself independently no-ops when disabled.
  const cfg = (await getFlowConfig()).effective;
  if (cfg.enabled) {
    try {
      await scheduledCypressPoll();
    } catch (err) {
      console.error('[GVL-CYPRESS-POLL] Error in scheduledCypressPoll within SLA trigger:', err);
    }
  }
  return runSlaNudge();
}
export async function onIssueCreatedOrUpdated(event) { return onIssueChange(event); }
