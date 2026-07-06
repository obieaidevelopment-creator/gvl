// Delivery/forecast rollup executor (T-053 — design spec §3B, the flagship maintenance
// fix). Thin @forge/api glue over the pure compute in src/lib/metrics/rollup.js. Runs
// DAILY, dispatched from src/scheduleddispatch.js's scheduledDaily (manifest: gvl-daily —
// trigger-cap consolidation, see that file), replacing the laptop cron
// jira-admin-tools/sync_sizing_and_forecasting.py (fragile, personal-token, no
// monitoring). Untested by convention (same as config.js/metricservice.js — glue only,
// the math lives in lib/metrics/rollup.js which IS fully unit-tested).
//
// Writes cf10615-10622 + cf10779 on every Project/Epic parent, AS APP (jira() in
// ./lib already uses api.asApp().requestJira — bypasses any hidden/edit-screen field
// restrictions a personal-token run would hit).
//
// Idempotent / reentrant: re-running this handler (scheduled or manually) always
// recomputes from live Jira state, so the SAME function that runs daily also serves
// as the one-time correction pass for the currently-stale corpus (e.g. UGVL-2017's
// 112.5%) — no separate "correction" code path is needed. The platform-engineer
// triggers one manual run post-deploy to correct existing stale values, then the daily
// schedule keeps them current. Coordination (not this file's job): the cron keeps
// running in parallel until its output is diffed against this job's for parity, and the
// stale native A4J "Total Story Points" automation rule is disabled once this job is live
// (two writers on the same field would race).
import { route } from '@forge/api';
import { jira, searchJqlSafe } from './lib';
import { getFieldMapping } from './config';
import { customfieldKey } from './lib/fieldmap';
import { computeRollup, leafChildContribution } from './lib/metrics/rollup';

const PARENT_FIELDS = ['summary', 'issuetype', 'parent', 'status'];

// Fetch every UGVL Project/Epic/Story/Bug issue with the fields needed to build the
// parent/child tree + rollup inputs. Single paginated sweep (mirrors the cron's
// get_all_ugvl_issues, generalized past its 50-row page size via lib.searchJqlSafe's
// nextPageToken-based pagination).
//
// F3 (G1 bounce): uses searchJqlSafe (not searchJql) so a mid-pagination failure is
// distinguishable from a genuine short result set — a portfolio-health writer must never
// silently compute + write a rollup off a partial issue set (a parent whose children
// landed on the lost page would get an under-counted completed/progress written as if
// it were the truth). runRollup aborts the whole sweep on `!ok` (see below).
async function fetchAllIssues(m) {
  const cf = m.customFields;
  const fields = [
    ...PARENT_FIELDS,
    customfieldKey(cf.sp),
    customfieldKey(cf.startDate),
    customfieldKey(cf.target),
    customfieldKey(cf.baseline),
    customfieldKey(cf.sizing),
  ];
  return searchJqlSafe(`project=${m.projects.main}`, fields, 5000);
}

// Build { key -> node } with parent/child links, mirroring the cron's issue_map.
function buildIssueMap(issues, m) {
  const cf = m.customFields;
  const map = {};
  for (const issue of issues) {
    const f = issue.fields || {};
    map[issue.key] = {
      key: issue.key,
      issuetype: f.issuetype && f.issuetype.name,
      parent: f.parent && f.parent.key,
      statusCategory: f.status && f.status.statusCategory && f.status.statusCategory.name,
      sp: f[customfieldKey(cf.sp)],
      startDate: f[customfieldKey(cf.startDate)],
      endDate: f[customfieldKey(cf.target)],
      baselineEndDate: f[customfieldKey(cf.baseline)],
      sizing: f[customfieldKey(cf.sizing)] && f[customfieldKey(cf.sizing)].value,
      children: [],
      rollup: null,
    };
  }
  for (const node of Object.values(map)) {
    if (node.parent && map[node.parent]) map[node.parent].children.push(node.key);
  }
  return map;
}

// Build the field-write payload for one computed rollup (skips writing a field whose
// computed value is null — null-honoring: don't overwrite a real prior value with a
// blanked-out one just because this run had no data, e.g. mid-flight parent w/ 0 children).
function buildPayload(rollup, m) {
  const cf = m.customFields;
  const fields = {};
  const set = (id, value) => {
    if (value !== null && value !== undefined) fields[customfieldKey(id)] = value;
  };
  set(cf.expectedSp, rollup.expectedSp);
  set(cf.rollupActual, rollup.rollupActualSp);
  set(cf.rollupCompleted, rollup.rollupCompletedSp);
  set(cf.tshirtProgress, rollup.tshirtProgressPct);
  set(cf.actualProgress, rollup.actualProgressPct);
  set(cf.remainingWeeks, rollup.remainingWeeks);
  set(cf.requiredRunRate, rollup.requiredRunRate);
  set(cf.slip, rollup.deliverySlipDays);
  if (rollup.deliveryRiskStatus) fields[customfieldKey(cf.deliveryRisk)] = { value: rollup.deliveryRiskStatus };
  return fields;
}

// Runs the full Project/Epic rollup sweep and writes results back as-app.
// nowMs is injected for testability of the caller (rollup.js itself is what's unit
// tested; this glue is exercised via the scheduled trigger / manual G4 correction run).
export async function runRollup(nowMs = Date.now()) {
  const { effective: m } = await getFieldMapping();
  const fetchResult = await fetchAllIssues(m);
  // F3: abort the entire run on a partial/failed read — never compute + write a rollup
  // off an incomplete issue set. No prior stored values are touched; the next scheduled
  // run (or a manual re-trigger) retries from scratch.
  if (!fetchResult.ok) {
    return { ok: false, aborted: true, reason: 'jql_search_failed', updated: 0, updatedKeys: [], errors: [] };
  }
  const issueMap = buildIssueMap(fetchResult.issues, m);

  const updates = [];
  const errors = [];

  // Epics first (their children are Story/Bug leaves).
  for (const node of Object.values(issueMap)) {
    if (node.issuetype !== 'Epic') continue;
    const children = node.children
      .map((k) => issueMap[k])
      .filter((c) => c && (c.issuetype === 'Story' || c.issuetype === 'Bug'))
      .map((c) => leafChildContribution(c.sp, c.statusCategory));
    node.rollup = computeRollup({
      issueType: 'Epic',
      sizing: node.sizing,
      startDate: node.startDate,
      endDate: node.endDate,
      baselineEndDate: node.baselineEndDate,
      children,
      nowMs,
    });
  }

  // Projects second (their children are Epics — contribute via the Epic's OWN already
  // -computed rollup, mirroring the cron's two-pass level-3-then-level-4 order).
  for (const node of Object.values(issueMap)) {
    if (node.issuetype !== 'Project') continue;
    const children = node.children
      .map((k) => issueMap[k])
      .filter((c) => c && c.issuetype === 'Epic' && c.rollup)
      .map((c) => ({ sp: c.rollup.rollupActualSp, completedSp: c.rollup.rollupCompletedSp }));
    node.rollup = computeRollup({
      issueType: 'Project',
      sizing: node.sizing,
      startDate: node.startDate,
      endDate: node.endDate,
      baselineEndDate: node.baselineEndDate,
      children,
      nowMs,
    });
  }

  // Write back every Project/Epic that got a rollup computed.
  for (const node of Object.values(issueMap)) {
    if (!node.rollup) continue;
    const fields = buildPayload(node.rollup, m);
    if (Object.keys(fields).length === 0) continue;
    const r = await jira('PUT', route`/rest/api/3/issue/${node.key}`, { fields });
    if (r.ok) updates.push(node.key);
    else errors.push({ key: node.key, status: r.status });
  }

  return { ok: errors.length === 0, updated: updates.length, updatedKeys: updates, errors };
}

// Note: scheduledRollup (the manifest scheduledTrigger handler) was removed (T-053 trigger-
// cap fix). The daily rollup is now dispatched via src/scheduleddispatch.js's scheduledDaily
// (manifest: gvl-daily), which calls runRollup() directly — same function, same daily
// cadence, different plumbing only.
