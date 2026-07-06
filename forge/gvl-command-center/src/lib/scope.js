// T-041 P1 Task 1 — scope.js: pure JQL composer + async scope resolver.
//
// Pure module: no @forge/* imports. All I/O in resolveScope is through the injected
// jira(filterId) dependency so the module is fully unit-testable without forge mocks.
import { dateClause } from './registry';

// Strip a trailing ORDER BY clause from a JQL string. Saved Jira filters almost always
// end in ORDER BY, which is invalid inside parentheses (and approximate-count rejects it
// anyway). We strip before wrapping so the composed JQL remains valid.
function stripOrderBy(jql) {
  return jql.replace(/\s+ORDER\s+BY\s+[\s\S]+$/i, '').trimEnd();
}

// Build a scoped JQL string by AND-composing up to three parts:
//   baseJql     — the scope's base constraint (from a saved filter or raw JQL config);
//                 empty string when scope is global/default.
//   metricClause — the metric's inherent JQL condition (from the registry).
//   dateWindow  — { start?, end?, field? }; uses the validated dateClause/isIsoDate sinks
//                 from lib/filters (T-010) so injection via malformed date strings is
//                 neutralised regardless of caller (failing isIsoDate → '' → no clause added).
//
// Each non-empty part is wrapped in parentheses before AND-composition, which isolates
// sub-clauses and prevents precedence surprises. ORDER BY in baseJql is stripped first so
// the composed JQL stays valid (ORDER BY can't appear inside parens / mid-query).
export function buildScopedJql(baseJql, metricClause, dateWindow) {
  const parts = [];

  if (baseJql && typeof baseJql === 'string' && baseJql.trim()) {
    const stripped = stripOrderBy(baseJql);
    if (stripped.trim()) parts.push(`(${stripped})`);
  }

  if (metricClause && typeof metricClause === 'string' && metricClause.trim()) {
    parts.push(`(${metricClause})`);
  }

  if (dateWindow) {
    // Reuse the T-010 validated sink: dateClause({dateRange:{start,end}}, field).
    // dateClause returns '' when bounds fail isIsoDate — injection is neutralised here.
    // The return format is ' AND field >= "x" AND field <= "y 23:59"'; strip the leading
    // ' AND ' to get a bare sub-clause we can wrap in ().
    const raw = dateClause(
      { dateRange: { start: dateWindow.start, end: dateWindow.end } },
      dateWindow.field,
    );
    const datePart = raw.startsWith(' AND ') ? raw.slice(5) : raw.trim();
    if (datePart) parts.push(`(${datePart})`);
  }

  return parts.join(' AND ');
}

// Resolve a scope config to a baseJql string. Async because the `filter` path fetches the
// saved filter's JQL from Jira via the injected jira(filterId) function.
//
// scopeConfig shapes:
//   { type: 'global'|'default' } — no extra scope; returns { ok:true, baseJql:'' }
//   { type: 'filter', filterId }  — fetch /rest/api/3/filter/{filterId}; return its .jql
//   { type: 'jql', jql }          — validate + pass through the raw JQL string
//
// jira(filterId) — async (filterId: string) => { ok: boolean, json: any }.
//   Injected by the caller (e.g. metricservice.js uses api.asUser().requestJira).
//   Fail-closed: a non-ok or thrown response → { ok:false, error }.
//
// Returned baseJql is NOT stripped of ORDER BY here — buildScopedJql handles that.
export async function resolveScope(scopeConfig, jira) {
  const type = (scopeConfig && scopeConfig.type) || 'default';

  if (type === 'global' || type === 'default') {
    return { ok: true, baseJql: '' };
  }

  if (type === 'filter') {
    const id = scopeConfig && scopeConfig.filterId;
    if (!id) return { ok: false, error: 'missing_filter_id' };
    try {
      const r = await jira(id);
      if (!r || !r.ok || !r.json) return { ok: false, error: 'filter_fetch_failed' };
      return { ok: true, baseJql: r.json.jql || '' };
    } catch (e) {
      return { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
  }

  if (type === 'jql') {
    const jqlStr = scopeConfig && scopeConfig.jql;
    if (!jqlStr || typeof jqlStr !== 'string' || !jqlStr.trim()) {
      return { ok: false, error: 'empty_jql' };
    }
    return { ok: true, baseJql: jqlStr };
  }

  return { ok: false, error: `unknown_scope_type: ${type}` };
}
