// GVL Automation pillar — Phase 1: auto board (#1) + projectID stamp (#2).
import { route, storage } from '@forge/api';
import { jira, searchJql, logEvent, getLog } from './lib';
import { classifyAccessTagging } from './lib/accesssweep';
import { ACCESS_GROUP_FIELD_NAME, RESTRICTED_LEVEL_NAME } from './lib/accessmodel';

const PROJECT_KEY = 'UGVL';
const PROJECT_TYPE_ID = '10200';          // "Project" issue type
const PROJECTID_CF = 'customfield_10746'; // projectID (product/module select)

const boardName = (summary) => `${summary} Kanban Board`;

// All boards in the UGVL project, name(lower) -> id, paginated.
async function listProjectBoards() {
  const byName = {};
  let start = 0;
  for (;;) {
    const r = await jira('GET', route`/rest/agile/1.0/board?projectKeyOrId=${PROJECT_KEY}&maxResults=50&startAt=${String(start)}`);
    if (!r.ok || !r.json) break;
    const vals = r.json.values || [];
    vals.forEach((b) => { byName[(b.name || '').toLowerCase()] = b.id; });
    if (r.json.isLast || vals.length === 0) break;
    start += vals.length;
  }
  return byName;
}

// ---- #1 Auto board: ensure a shared filter + kanban board for a Project issue ----
export async function ensureBoardForProject(issueKey, summary, projectNumericId, existingBoards) {
  const name = boardName(summary);
  console.log('[GVL] ensureBoard start', issueKey, 'name=', name, 'projId=', projectNumericId);
  // fast-path claim
  const rec = await storage.get(`board:${issueKey}`);
  if (rec && rec.boardId) return { action: 'skipped', boardId: rec.boardId };
  // authoritative existence check (by name) so we never duplicate (reuse caller's list if given)
  const existing = existingBoards || await listProjectBoards();
  const hit = existing[name.toLowerCase()];
  if (hit) {
    await storage.set(`board:${issueKey}`, { boardId: hit, name });
    return { action: 'skipped', boardId: hit };
  }
  // build the board filter JQL from the Project + its child epics
  const epics = await searchJql(`project=${PROJECT_KEY} AND issuetype=Epic AND parent=${issueKey}`, ['key'], 200);
  const epicKeys = epics.map((e) => e.key);
  const scope = [`parent = ${issueKey}`, `key = ${issueKey}`];
  if (epicKeys.length) {
    scope.push(`parent in (${epicKeys.join(', ')})`);
    scope.push(`key in (${epicKeys.join(', ')})`);
  }
  const jql = `project = ${PROJECT_KEY} AND (${scope.join(' OR ')}) ORDER BY Rank ASC`;

  const f = await jira('POST', route`/rest/api/3/filter`, {
    name: `UGVL - ${issueKey} Board Filter`,
    description: `Auto-generated filter for the ${summary} board.`,
    jql,
    sharePermissions: [{ type: 'project', project: { id: String(projectNumericId) } }],
  });
  console.log('[GVL] filter create status', f.status);
  if (!f.ok) {
    console.error('[GVL] filter create FAILED', f.status, JSON.stringify(f.json).slice(0, 250));
    await logEvent('board', 'failed', issueKey, `filter ${f.status}: ${JSON.stringify(f.json).slice(0, 120)}`);
    return { action: 'failed' };
  }
  // Share company-wide (all logged-in users) so the board is visible to everyone, not just its owner.
  await jira('POST', route`/rest/api/3/filter/${f.json.id}/permission`, { type: 'authenticated' });
  const b = await jira('POST', route`/rest/agile/1.0/board`, {
    name, type: 'kanban', filterId: Number(f.json.id),
    location: { type: 'project', projectKeyOrId: PROJECT_KEY },
  });
  console.log('[GVL] board create status', b.status);
  if (!b.ok) {
    console.error('[GVL] board create FAILED', b.status, JSON.stringify(b.json).slice(0, 250));
    await logEvent('board', 'failed', issueKey, `board ${b.status}: ${JSON.stringify(b.json).slice(0, 120)}`);
    return { action: 'failed' };
  }
  await storage.set(`board:${issueKey}`, { boardId: b.json.id, name, filterId: f.json.id });
  await logEvent('board', 'created', issueKey, `board #${b.json.id} (${name})`);
  return { action: 'created', boardId: b.json.id };
}

// ---- #2 projectID stamp: copy parent's projectID to a newly created child ----
export async function stampProjectId(issueKey) {
  const r = await jira('GET', route`/rest/api/3/issue/${issueKey}?fields=parent,${PROJECTID_CF}`);
  if (!r.ok || !r.json) return { action: 'skipped' };
  const fields = r.json.fields || {};
  if (fields[PROJECTID_CF]) return { action: 'skipped' };       // already set
  const parentKey = fields.parent && fields.parent.key;
  if (!parentKey) return { action: 'skipped' };
  const p = await jira('GET', route`/rest/api/3/issue/${parentKey}?fields=${PROJECTID_CF}`);
  const pv = p.ok && p.json && p.json.fields && p.json.fields[PROJECTID_CF];
  if (!pv || !pv.value) return { action: 'skipped' };
  const u = await jira('PUT', route`/rest/api/3/issue/${issueKey}`, { fields: { [PROJECTID_CF]: { value: pv.value } } });
  if (u.ok) { await logEvent('projectId', 'stamped', issueKey, `= ${pv.value}`); return { action: 'stamped' }; }
  await logEvent('projectId', 'failed', issueKey, `${u.status}`);
  return { action: 'failed' };
}

// ---- Trigger: issue created (boards for Projects, projectID stamp for children) ----
export async function onIssueCreated(event) {
  console.log('[GVL] onIssueCreated event=', JSON.stringify(event).slice(0, 600));
  try {
    const key = event && event.issue && (event.issue.key || event.issue.id);
    if (!key) { console.log('[GVL] no issue key in event'); return; }
    const r = await jira('GET', route`/rest/api/3/issue/${key}?fields=summary,issuetype,project,parent`);
    if (!r.ok || !r.json) { console.log('[GVL] issue fetch failed', r.status); return; }
    const f = r.json.fields || {};
    console.log('[GVL] issue', r.json.key, 'type=', f.issuetype && f.issuetype.id, 'project=', f.project && f.project.key);
    if (f.project && f.project.key !== PROJECT_KEY) { console.log('[GVL] not UGVL, skip'); return; }
    if (f.issuetype && f.issuetype.id === PROJECT_TYPE_ID) {
      const res = await ensureBoardForProject(r.json.key, f.summary, f.project && f.project.id);
      console.log('[GVL] ensureBoard ->', JSON.stringify(res));
    }
    if (f.parent && f.parent.key) {
      const sres = await stampProjectId(r.json.key);
      console.log('[GVL] stampProjectId ->', JSON.stringify(sres));
    }
  } catch (e) {
    console.error('[GVL] onIssueCreated error', e && e.stack ? e.stack : e);
    await logEvent('automation', 'failed', 'onIssueCreated', String(e).slice(0, 120));
  }
}

// ---- Scheduled + on-demand reconcile (safety net + backfill) ----
export async function runReconcile() {
  const projects = await searchJql(`project=${PROJECT_KEY} AND issuetype=Project`, ['summary', 'project'], 500);
  const boards = await listProjectBoards();
  let created = 0; let skipped = 0; let failed = 0;
  for (const p of projects) {
    const res = await ensureBoardForProject(p.key, p.fields.summary, p.fields.project && p.fields.project.id, boards);
    if (res.action === 'created') created += 1;
    else if (res.action === 'failed') failed += 1;
    else skipped += 1;
  }
  const orphans = await searchJql(`project=${PROJECT_KEY} AND parent is not EMPTY AND cf[10746] is EMPTY`, ['key'], 300);
  let stamped = 0;
  for (const o of orphans) {
    if ((await stampProjectId(o.key)).action === 'stamped') stamped += 1;
  }
  const sweep = await runAccessSweep();
  await logEvent('reconcile', 'ran', null, `boards +${created} (${skipped} ok, ${failed} failed); projectId +${stamped}`);
  return { created, skipped, failed, stamped, sweep };
}

// ---- Access-tagging sweep (spec §5.7/D13) ----
const SECURITY_SCHEME_ID = '10001';

// Resolve the Access Group custom-field key by name via the live search endpoint
// (avoids the heavily-cached /rest/api/3/field list on sandbox).
async function resolveAccessGroupKey() {
  const r = await jira('GET', route`/rest/api/3/field/search?query=${ACCESS_GROUP_FIELD_NAME}&maxResults=50`);
  const values = (r.ok && r.json && r.json.values) || [];
  const f = values.find((x) => x.name === ACCESS_GROUP_FIELD_NAME);
  return f ? f.id : null;
}

// The Project Restricted level id, read back from scheme 10001 by name.
async function resolveRestrictedLevelId() {
  const r = await jira('GET', route`/rest/api/3/issuesecurityschemes/${SECURITY_SCHEME_ID}`);
  const levels = (r.ok && r.json && r.json.levels) || [];
  const lvl = levels.find((l) => l.name === RESTRICTED_LEVEL_NAME);
  return lvl ? lvl.id : null;
}

// Existing ugvl-access-* groups (for the missing-group check).
async function knownAccessGroups() {
  const r = await jira('GET', route`/rest/api/3/groups/picker?query=ugvl-access-&maxResults=200`);
  const groups = (r.ok && r.json && r.json.groups) || [];
  return groups.map((g) => g.name).filter((n) => /^ugvl-access-.+$/.test(n));
}

// Gap-detection & reconciliation sweep (spec §5.7/D13). Reports coverage gaps,
// drift and missing groups; optionally auto-retags coverage gaps whose group exists.
export async function runAccessSweep({ autoRetag = false } = {}) {
  const agKey = await resolveAccessGroupKey();
  if (!agKey) {
    await logEvent('accessSweep', 'skipped', null, 'Access Group field not found');
    return { coverageGaps: [], drift: [], missingGroups: [], retagged: 0 };
  }
  // Cap must exceed the restrictable-issue population (~1734) with growth headroom;
  // the sweep is the only automated backstop, so it must not silently miss issues.
  const SWEEP_CAP = 5000;
  const raw = await searchJql(`project=${PROJECT_KEY} AND cf[10746] is not EMPTY`,
    ['security', PROJECTID_CF, agKey], SWEEP_CAP);
  const truncated = raw.length >= SWEEP_CAP;
  const issues = raw.map((i) => {
    const f = i.fields || {};
    const pv = f[PROJECTID_CF];
    const ag = f[agKey];
    return {
      key: i.key,
      projectId: pv && pv.value,
      securityLevelName: f.security && f.security.name,
      accessGroup: ag && ag.name,
    };
  });
  const known = await knownAccessGroups();
  const { coverageGaps, drift, missingGroups } = classifyAccessTagging(issues, known);

  let retagged = 0;
  if (autoRetag && coverageGaps.length) {
    const levelId = await resolveRestrictedLevelId();
    const knownSet = new Set(known);
    for (const g of coverageGaps) {
      if (!levelId || !knownSet.has(g.expected)) continue; // never write a nonexistent group
      const u = await jira('PUT', route`/rest/api/3/issue/${g.key}?notifyUsers=false`,
        { fields: { security: { id: levelId }, [agKey]: { name: g.expected } } });
      if (u.ok) retagged += 1;
    }
  }
  await logEvent('accessSweep', 'ran', null,
    `gaps ${coverageGaps.length}, drift ${drift.length}, missingGroups ${missingGroups.length}, retagged ${retagged}`
    + (truncated ? ` (WARNING: hit ${SWEEP_CAP}-issue cap — coverage truncated, raise SWEEP_CAP)` : ''));
  return { coverageGaps, drift, missingGroups, retagged };
}

// ---- UI data (status table + activity log) ----
export async function getAutomationData() {
  const projects = await searchJql(`project=${PROJECT_KEY} AND issuetype=Project`, ['summary'], 500);
  const boards = await listProjectBoards();
  const rows = projects.map((p) => {
    const id = boards[boardName(p.fields.summary).toLowerCase()];
    return { key: p.key, summary: p.fields.summary, hasBoard: !!id, boardId: id || null };
  });
  const log = (await getLog()).slice().reverse();
  return { boards: rows, log };
}
