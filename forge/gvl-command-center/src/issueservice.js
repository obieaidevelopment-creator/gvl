import api, { route } from '@forge/api';

// T-043 F-4: additively extended with duedate and resolution so CCB preset tiles
// can request those columns. The response mapper (below) also surfaces them.
// T-044: additively extended with the 5 RICE custom fields (11017–11021) so the
// RICE dashboard scoreField can be fetched and returned. Purely additive.
const ALLOWED = new Set([
  'summary', 'status', 'assignee', 'priority', 'issuetype', 'duedate', 'resolution',
  // RICE fields (T-044): Reach, Impact, Confidence, Effort, RICE Score (auto-computed)
  'customfield_11017', 'customfield_11018', 'customfield_11019', 'customfield_11020', 'customfield_11021',
]);
const DEFAULT_FIELDS = ['summary', 'status', 'assignee'];

export async function getIssues(payload) {
  const jql        = payload && payload.jql;
  const fields     = (payload && Array.isArray(payload.fields) && payload.fields.length)
    ? payload.fields : DEFAULT_FIELDS;
  const maxResults = Math.min(Math.max(1, Number((payload && payload.maxResults) || 10)), 50);

  if (!jql || !String(jql).trim()) return { ok: false, error: 'JQL is required' };

  // summary is always fetched; filter the rest to the allowed set
  const fieldList = ['summary', ...fields.filter(f => ALLOWED.has(f) && f !== 'summary')];

  try {
    // A-01: run as the INVOKING USER, not the app. payload.jql is arbitrary free-form JQL the
    // user types into the gadget Edit panel; executing it as the app leaked issues in restricted
    // projects / issue-security levels the viewer personally cannot see (permission-boundary
    // bypass). asUser scopes results to the viewer's own Jira permissions. Fail closed: the
    // enclosing try/catch (thrown → {ok:false}) and the !res.ok guard (non-2xx → {ok:false})
    // never fall back to asApp — mirrors metricservice.searchJqlAsUser / approxCountAsUser.
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql, fields: fieldList, maxResults }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { ok: false, error: (err.errorMessages && err.errorMessages[0]) || `search failed (${res.status})` };
    }
    const json = await res.json();
    const issues = (json.issues || []).map(i => ({
      key: i.key,
      summary: i.fields.summary || '',
      status: i.fields.status
        ? { name: i.fields.status.name, category: i.fields.status.statusCategory?.key || 'undefined' }
        : null,
      assignee: i.fields.assignee ? i.fields.assignee.displayName : null,
      priority: i.fields.priority ? i.fields.priority.name : null,
      issuetype: i.fields.issuetype ? i.fields.issuetype.name : null,
      // F-4: extended fields for CCB tiles (IssueListView render-layer not yet updated — T-043 F-4b)
      duedate: i.fields.duedate || null,
      resolution: i.fields.resolution ? i.fields.resolution.name : null,
      // T-044: RICE fields — use ?? null (not || null) so a legitimate 0 is not coerced to null
      customfield_11017: i.fields.customfield_11017 ?? null,
      customfield_11018: i.fields.customfield_11018 ?? null,
      customfield_11019: i.fields.customfield_11019 ?? null,
      customfield_11020: i.fields.customfield_11020 ?? null,
      customfield_11021: i.fields.customfield_11021 ?? null,
    }));
    return { ok: true, issues, total: json.total || issues.length };
  } catch (e) {
    return { ok: false, error: e.message || 'search failed' };
  }
}
