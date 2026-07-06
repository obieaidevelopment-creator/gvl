// Shared automation framework: authenticated REST with backoff, paginated search, activity log.
import api, { route, storage } from '@forge/api';

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

// asApp requestJira with retry/backoff on 429 + 5xx (honors Retry-After).
export async function jira(method, routeObj, body, attempt = 0) {
  const res = await api.asApp().requestJira(routeObj, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    const ra = Number(res.headers.get('retry-after'));
    const wait = ra > 0 ? ra * 1000 : Math.min(500 * 2 ** attempt, 16000);
    await sleep(wait);
    return jira(method, routeObj, body, attempt + 1);
  }
  let json = null;
  try { json = await res.json(); } catch (e) { json = null; }
  return { status: res.status, ok: res.ok, json };
}

// Paginated JQL search — returns { ok, issues, error } so callers can distinguish a
// failed read from a genuine empty result. Used by runAbandonedDetection (Blocker 1 fix).
export async function searchJqlSafe(jql, fields, cap = 1000) {
  const issues = [];
  let token = null;
  let failed = false;
  do {
    const body = { jql, fields, maxResults: 100 };
    if (token) body.nextPageToken = token;
    const r = await jira('POST', route`/rest/api/3/search/jql`, body);
    if (!r.ok || !r.json) { failed = true; break; }
    (r.json.issues || []).forEach((i) => issues.push(i));
    token = r.json.nextPageToken;
    if (issues.length >= cap) break;
  } while (token);
  return failed ? { ok: false, issues, error: 'jql_search_failed' } : { ok: true, issues };
}

// Paginated JQL search (new search/jql endpoint, nextPageToken).
// Returns issues array directly. Delegates to searchJqlSafe — errors return [].
// Existing callers (automation, metricservice, flowservice) use this path unchanged.
export async function searchJql(jql, fields, cap = 1000) {
  return (await searchJqlSafe(jql, fields, cap)).issues;
}

// --- Activity log (best-effort: single rolling list; low volume in Phase 1) ---
const LOG_KEY = 'automation:log';
export async function logEvent(automation, action, target, detail) {
  try {
    const cur = (await storage.get(LOG_KEY)) || [];
    cur.push({ ts: new Date().toISOString(), automation, action, target: target || null, detail: detail || null });
    await storage.set(LOG_KEY, cur.slice(-50));
  } catch (e) { /* logging is non-critical */ }
}
export async function getLog() {
  return (await storage.get(LOG_KEY)) || [];
}
