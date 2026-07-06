// PRD Sync — fetch a linked Google-Docs PRD, deterministically summarize it, and
// stage a draft-and-approve update of Description + Acceptance Criteria.
// Draft-and-approve: the schedule/Sync only STAGES a proposal + posts a comment;
// nothing is written to Description/AC until a human Approves via the panel.
import Resolver from '@forge/resolver';
import api, { route, fetch } from '@forge/api';
import { jira, logEvent } from './lib';
import { parsePrd, toAdf } from './prd_parse.mjs';

const PRD_URL_FIELD = 'customfield_10700';   // PRD Document URL (url)
const AC_FIELD = 'customfield_10068';        // Acceptance Criteria (rich textarea -> ADF)
const GOAL_FIELD = 'customfield_10812';      // Goal (rich textarea -> ADF), from PRD Goals & Success Metrics
const PROP_KEY = 'gvl-prd-sync';             // per-issue state (issue property)

// ---- pure helpers ----
export function exportUrl(docUrl) {
  const m = String(docUrl || '').match(/\/document\/d\/([\w-]+)/);
  return m ? `https://docs.google.com/document/d/${m[1]}/export?format=txt` : null;
}

// Stable, fast change-detection hash (FNV-1a 32-bit) -> hex string.
export function hashText(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

// ADF bullet list from requirement items (Acceptance Criteria field is rich text).
export function toAdfBulletList(items) {
  const list = items && items.length ? items : ['(no requirements extracted)'];
  return {
    type: 'doc',
    version: 1,
    content: [{
      type: 'bulletList',
      content: list.map((t) => ({
        type: 'listItem',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: String(t) }] }],
      })),
    }],
  };
}

// ---- IO ----
async function fetchDocText(docUrl) {
  const url = exportUrl(docUrl);
  if (!url) throw new Error('not_a_google_doc_url');
  // Google rejects export requests without a browser-like User-Agent (403), and the
  // export endpoint 302-redirects to *.googleusercontent.com (also egress-allowed).
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GVL-PRD-Sync/1.0)' },
  });
  if (!res.ok) throw new Error(`fetch_failed_${res.status}`);
  return res.text();
}

async function getState(key) {
  const r = await jira('GET', route`/rest/api/3/issue/${key}/properties/${PROP_KEY}`);
  return r.status === 200 && r.json ? (r.json.value || {}) : {};
}
async function setState(key, state) {
  await jira('PUT', route`/rest/api/3/issue/${key}/properties/${PROP_KEY}`, state);
}
async function addComment(key, text) {
  await jira('POST', route`/rest/api/3/issue/${key}/comment`, { body: toAdf(text) });
}
async function getPrdUrl(key) {
  const r = await jira('GET', route`/rest/api/3/issue/${key}?fields=${PRD_URL_FIELD}`);
  return r.json && r.json.fields ? (r.json.fields[PRD_URL_FIELD] || null) : null;
}

// ---- core ----
// Fetch the PRD, and if its text changed (and isn't already pending or previously
// rejected), stage a proposal + post a draft comment. Returns a short status string.
export async function syncOne(key, docUrl) {
  const prior = await getState(key);
  // Never disturb a live proposal (and skip the fetch) — checked BEFORE fetching so a
  // transient fetch failure on the daily sweep can't flip a Pending proposal to Error.
  if (prior.status === 'Pending') return 'pending';
  let text;
  try {
    text = await fetchDocText(docUrl);
  } catch (e) {
    await setState(key, { ...prior, sourceUrl: docUrl, status: 'Error', error: String(e.message || e) });
    return 'error';
  }
  const h = hashText(text);
  if (h === prior.lastHash) return 'unchanged';
  if (h === prior.rejectedHash) return 'rejected-unchanged';
  const parsed = parsePrd(text);
  await setState(key, {
    ...prior,
    sourceUrl: docUrl,
    status: 'Pending',
    pendingHash: h,
    staged: { summaryText: parsed.summaryText, acItems: parsed.acceptanceItems, goalText: parsed.goals },
    stagedAt: new Date().toISOString(),
    error: null,
  });
  await addComment(key, '\u{1F916} Proposed PRD sync is ready. Open the "PRD Sync" panel on this issue to review and Approve or Reject.');
  await logEvent('prd-sync', 'staged', key, null);
  return 'staged';
}

export async function applyStaged(key, accountId) {
  const st = await getState(key);
  if (st.status !== 'Pending' || !st.staged) return { ok: false, reason: 'nothing_pending' };
  const fields = {
    description: toAdf(st.staged.summaryText),
    [AC_FIELD]: toAdfBulletList(st.staged.acItems),
  };
  if (st.staged.goalText) fields[GOAL_FIELD] = toAdf(st.staged.goalText);
  const w = await jira('PUT', route`/rest/api/3/issue/${key}`, { fields });
  if (!w.ok) {
    // Write failed — DO NOT mark Applied or post a success comment. Keep the proposal
    // Pending (so it stays actionable for retry) and record the error.
    await setState(key, { ...st, error: `write_failed_${w.status}` });
    await logEvent('prd-sync', 'apply-failed', key, `status ${w.status}`);
    return { ok: false, reason: `write_failed_${w.status}` };
  }
  await setState(key, {
    ...st,
    status: 'Applied',
    lastHash: st.pendingHash,
    pendingHash: null,
    staged: null,
    appliedBy: accountId || 'unknown',
    appliedAt: new Date().toISOString(),
    error: null,
  });
  await addComment(key, `✅ PRD sync applied — approved via the PRD Sync panel by accountId ${accountId || 'unknown'}.`);
  await logEvent('prd-sync', 'applied', key, accountId || null);
  return { ok: true };
}

export async function rejectStaged(key) {
  const st = await getState(key);
  if (st.status !== 'Pending') return { ok: false, reason: 'nothing_pending' };
  await setState(key, { ...st, status: 'Idle', rejectedHash: st.pendingHash, pendingHash: null, staged: null });
  await logEvent('prd-sync', 'rejected', key, null);
  return { ok: true };
}

// ---- panel resolver ----
const resolver = new Resolver();
const issueKey = (req) => req.context.extension.issue.key;
// URL source of truth: the PRD Document URL field if present, else a link pasted into
// the panel (persisted in the issue-property state) — so no per-project field config is needed.
const knownUrl = (st, fieldUrl) => fieldUrl || (st && st.sourceUrl) || null;

// Per-issue authorization: true iff the INVOKING USER holds EDIT_ISSUES on this issue.
// Queries asUser() mypermissions (NOT asApp(), which carries the app's own elevated perms)
// and fails CLOSED — any error, missing/invalid user context, or malformed response → false
// (deny). The single idiom for every issue-scoped write gate in this file: approve (T-021)
// and generate/syncNow/reject (T-026). Mirrors requireAdmin() in authz.js, issue+EDIT_ISSUES
// scoped instead of global ADMINISTER. The panel modules are reachable by any user who can
// merely VIEW the issue, so this resolver guard is the real protection.
export async function canEditIssue(key) {
  try {
    const res = await api.asUser().requestJira(
      route`/rest/api/3/mypermissions?issueKey=${key}&permissions=EDIT_ISSUES`,
      { headers: { Accept: 'application/json' } },
    );
    const j = await res.json().catch(() => null);
    return !!(j && j.permissions && j.permissions.EDIT_ISSUES && j.permissions.EDIT_ISSUES.havePermission === true);
  } catch (e) {
    return false;
  }
}

resolver.define('getState', async (req) => {
  const key = issueKey(req);
  const st = await getState(key);
  return { ...st, prdUrl: knownUrl(st, await getPrdUrl(key)), key };
});
resolver.define('syncNow', async (req) => {
  const key = issueKey(req);
  // syncNow posts a bot comment on the issue and stages a proposal a viewer could spam —
  // both are issue-scoped mutations, so require EDIT_ISSUES (same bar as approve).
  if (!(await canEditIssue(key))) return { ok: false, reason: 'no_edit_permission' };
  const st0 = await getState(key);
  const url = knownUrl(st0, await getPrdUrl(key));
  if (!url) return { ok: false, reason: 'no_prd_url' };
  const result = await syncOne(key, url);
  return { ok: true, result, state: { ...(await getState(key)), prdUrl: url, key } };
});
// Paste a PRD link directly in the panel: persist it (best-effort to the field) and stage.
resolver.define('generate', async (req) => {
  const key = issueKey(req);
  // generate writes the PRD URL custom field on the issue (a direct issue-content
  // mutation) before staging — require EDIT_ISSUES.
  if (!(await canEditIssue(key))) return { ok: false, reason: 'no_edit_permission' };
  const url = ((req.payload && req.payload.url) || '').trim();
  if (!/^https:\/\/docs\.google\.com\/document\/d\//.test(url)) return { ok: false, reason: 'invalid_url' };
  // Best-effort write to the field (ignored if the field isn't on this project) — the
  // staged state below keeps sourceUrl regardless, so the sync works either way.
  await jira('PUT', route`/rest/api/3/issue/${key}`, { fields: { [PRD_URL_FIELD]: url } });
  const result = await syncOne(key, url);
  return { ok: true, result, state: { ...(await getState(key)), prdUrl: url, key } };
});
resolver.define('approve', async (req) => {
  const key = issueKey(req);
  // Authorization gate: only a user who can edit THIS issue may approve a write.
  if (!(await canEditIssue(key))) return { ok: false, reason: 'no_edit_permission' };
  return applyStaged(key, req.context.accountId);
});
resolver.define('reject', async (req) => {
  const key = issueKey(req);
  // reject discards a pending proposal AND records rejectedHash, which suppresses future
  // auto-staging of that exact PRD content — a workflow-state mutation symmetric to the
  // EDIT_ISSUES-gated approve. Gate it so a mere viewer can't dismiss/suppress an editor's
  // staged proposal.
  if (!(await canEditIssue(key))) return { ok: false, reason: 'no_edit_permission' };
  return rejectStaged(key);
});

export const prdResolver = resolver.getDefinitions();
