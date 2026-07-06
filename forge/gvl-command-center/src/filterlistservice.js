// T-041 P1 Task 3 — listJiraFilters: returns the invoking user's accessible Jira filters.
//
// Permission model: runs as the INVOKING USER (asUser), never as-app. The filter picker
// in the KPI gadget Edit panel shows only filters the user can actually access — an as-app
// call would let the user save a filter they can't read at compute time. Fail-closed: any
// non-ok or thrown read → {ok:false,error}; the picker renders an honest empty/error state.
import api, { route } from '@forge/api';

// GET /rest/api/3/filter/search — returns the current user's recent/shared filters.
// Mapped to [{id,name}] for the scope picker. Sensible page size (50); pagination not needed
// for the picker UX (the user is shown a list to choose from, not a full export).
export async function listJiraFilters() {
  let res;
  try {
    res = await api.asUser().requestJira(
      route`/rest/api/3/filter/search?maxResults=50&expand=jql`,
      { headers: { Accept: 'application/json' } },
    );
  } catch (e) {
    return { ok: false, error: (e && e.message) ? e.message : String(e) };
  }

  if (!res.ok) {
    let errMsg = 'filter_list_failed';
    try {
      const j = await res.json().catch(() => null);
      if (j && j.errorMessages && j.errorMessages.length) errMsg = j.errorMessages[0];
    } catch (_) { /* ignore */ }
    return { ok: false, error: errMsg };
  }

  let json = null;
  try { json = await res.json(); } catch (e) { json = null; }

  // Defensive: if the body is missing/malformed, treat as empty list rather than erroring.
  const values = (json && Array.isArray(json.values)) ? json.values : [];
  const filters = values.map((f) => ({ id: f.id, name: f.name }));
  return { ok: true, filters };
}
