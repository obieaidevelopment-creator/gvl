// Metric Registry runtime executor: resolve a registry metric to a value + metadata, using
// the effective field map. Thin @forge/api glue over the pure registry — kept out of lib/.
import api, { route } from '@forge/api';
import { jira, searchJql } from './lib';
import { ratioPct } from './lib/util';
import { getMetricDef, band } from './lib/registry';
import { getFieldMapping } from './config';
import { buildScopedJql, resolveScope } from './lib/scope';

// Resolve a JQL to its approximate issue count. A FAILED or malformed read (non-ok, missing
// json, or a body without a finite `count`) returns null — NOT 0 — so the caller bands it as
// "no data" instead of a confident-but-false status (T-029: a masked 0 rendered ccb-open GREEN
// "0 open changes" on a read that actually failed). A genuine successful count of 0 is a real
// GOOD state and is preserved as 0 (Number.isFinite(0) === true).
async function approxCount(jql) {
  const r = await jira('POST', route`/rest/api/3/search/approximate-count`, { jql });
  return r.ok && r.json && Number.isFinite(r.json.count) ? r.json.count : null;
}

// Like approxCount but runs as the INVOKING USER (asUser) — used for scope-aware metric
// execution (T-041 P1). Fail-closed: any error (throw, !ok, missing count) → null "no data".
// A genuine successful count of 0 is preserved as 0 (Number.isFinite(0) === true).
// NEVER falls back to asApp — a permission-denied or missing-context read fails to null.
// Exported (T-042 P1b) so the reporting engine's date-bucket count-series path REUSES this exact
// asUser approximate-count primitive (one call per bucket) instead of re-deriving it — getMetric's
// use and behaviour are unchanged (additive export only).
export async function approxCountAsUser(jql) {
  let res;
  try {
    res = await api.asUser().requestJira(route`/rest/api/3/search/approximate-count`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql }),
    });
  } catch (e) {
    return null; // fail-closed: no user context / permission denied → null "no data"
  }
  let json = null;
  try { json = await res.json(); } catch (e) { json = null; }
  return (res.ok && json && Number.isFinite(json.count)) ? json.count : null;
}

// Paginated JQL search as the INVOKING USER — mirrors the default-path searchJql but goes
// through api.asUser().requestJira. Used by resolveMetricValue for scope-aware 'search' metrics.
// Fail-closed: throw, !ok, or bad json → null "no data" (never falls back to asApp).
// A genuine empty result (ok, issues:[]) returns [] — the caller distinguishes null (failed)
// from [] (real empty) and runs compute on the latter.
// Exported (T-042) so the generic reporting engine (reportservice.runReport) REUSES this exact
// asUser fetch-then-reduce primitive instead of re-deriving pagination — getMetric's use and
// behaviour are unchanged (additive export only).
export async function searchJqlAsUser(jql, fields, cap = 2000) {
  const issues = [];
  let token = null;
  do {
    const body = { jql, fields, maxResults: 100 };
    if (token) body.nextPageToken = token;
    let res;
    try {
      res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      return null; // fail-closed: no user context / permission denied / network error
    }
    if (!res.ok) return null; // fail-closed: non-2xx (e.g. 403 Forbidden)
    let json = null;
    try { json = await res.json(); } catch (e) { return null; }
    if (!json) return null;
    (json.issues || []).forEach((i) => issues.push(i));
    token = json.nextPageToken || null;
    if (issues.length >= cap) break;
  } while (token);
  return issues;
}

// Fetch a saved Jira filter's JQL as the invoking user. Returns { ok, json } matching the
// shape resolveScope expects for its injected jira(filterId) dependency (lib/scope.js).
// Fail-closed: any error → { ok:false, json:null }.
// Exported (T-042) so reportservice reuses the SAME asUser filter-fetch as the injected
// jira() for resolveScope — getMetric's behaviour is unchanged (additive export only).
export async function userFetchFilter(filterId) {
  try {
    const res = await api.asUser().requestJira(
      route`/rest/api/3/filter/${filterId}`,
      { headers: { Accept: 'application/json' } },
    );
    let json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    return { ok: res.ok, json };
  } catch (e) {
    return { ok: false, json: null };
  }
}

// Pluggable metric value resolution (registry now; P2: 'calculated' source slots in here).
// For the scope-aware path: compose a scoped JQL from the resolved baseJql + metric clause
// + optional date window, then execute as the invoking user.
// All three kinds are fully scope-aware (T-041 P2a). Non-negotiable invariants:
//   - asUser ONLY — never falls back to asApp; permission-denied / failed → null "no data".
//   - Null-honoring: failed count/search → null; denom 0 → null (ratioPct handles it).
//   - Injection-safe: every JQL is composed via buildScopedJql (the validated sinks).
//   - Default-path (as-app, in getMetric below) is UNCHANGED byte-identical.
async function resolveMetricValue(def, scopeBaseJql, dateWindow, fieldMap) {
  if (def.kind === 'count') {
    const composed = buildScopedJql(scopeBaseJql, def.jql({}, fieldMap), dateWindow);
    return approxCountAsUser(composed);
  }

  if (def.kind === 'ratio') {
    // Each clause composed independently with the scope — numerator and denominator get
    // different metric JQLs but the same scope base, matching the default-path Promise.all.
    const numJql = buildScopedJql(scopeBaseJql, def.numeratorJql({}, fieldMap), dateWindow);
    const denJql = buildScopedJql(scopeBaseJql, def.denominatorJql({}, fieldMap), dateWindow);
    const [num, den] = await Promise.all([
      approxCountAsUser(numJql),
      approxCountAsUser(denJql),
    ]);
    // Mirror default-path null-honoring (T-029/T-027): a failed count read (approxCountAsUser
    // → null) propagates as null rather than being coerced into a fabricated value.
    // ratioPct handles the true empty-denominator case (den===0 → null, T-027 false-band).
    return (num == null || den == null) ? null : ratioPct(num, den);
  }

  if (def.kind === 'search') {
    // Mirror the default-path search (searchJql + def.compute) but as-user over the scope.
    // {} filters: scoping is applied via buildScopedJql, not the module/date filter.
    const composed = buildScopedJql(scopeBaseJql, def.jql({}, fieldMap), dateWindow);
    const issues = await searchJqlAsUser(composed, def.searchFields(fieldMap), def.cap || 2000);
    if (issues == null) return null; // fail-closed: search read failed → null "no data"
    return def.compute(issues, fieldMap, { nowMs: Date.now(), filters: {} });
  }

  return null; // unknown kind — future-proofing
}

export async function getMetric(metricId, opts = {}) {
  const def = getMetricDef(metricId);
  if (!def) return { ok: false, error: `unknown metric: ${metricId}` };

  const o = opts || {};

  // Format detection: the new opts object has at least one of scope/dateWindow/thresholds/
  // filters. Legacy callers pass filter objects like { module:'CVI', dateRange:{...} } as the
  // second arg directly — those objects never carry these keys, so the legacy path is preserved
  // exactly (byte-identical output, same as pre-T-041).
  const isNewFormat = 'scope' in o || 'dateWindow' in o || 'thresholds' in o || 'filters' in o;
  const filters = isNewFormat ? (o.filters || {}) : o;
  const scope = isNewFormat ? o.scope : undefined;
  const dateWindow = isNewFormat ? o.dateWindow : undefined;
  const thresholdsOverride = isNewFormat ? o.thresholds : undefined;

  // Default/absent/global scope → today's as-app path unchanged (backward compat).
  const isDefaultScope = !scope || scope.type === 'default' || scope.type === 'global';

  if (isDefaultScope) {
    // EXISTING path — no functional change from pre-T-041. Produces byte-identical output
    // when opts is absent or scope is absent/default (the T-041 backward-compat invariant).
    const { effective: m } = await getFieldMapping();
    const f = filters;
    let value;
    if (def.kind === 'count') {
      value = await approxCount(def.jql(f, m));
    } else if (def.kind === 'ratio') {
      const [num, den] = await Promise.all([
        approxCount(def.numeratorJql(f, m)),
        approxCount(def.denominatorJql(f, m)),
      ]);
      // A FAILED count read (approxCount -> null) must propagate as null, not be coerced into a
      // fabricated value: `null / den` is 0 in JS, so ratioPct(null, den) would yield a false 0%
      // RED on a read that actually failed (T-029). Guard first, then ratioPct handles the true
      // empty-denominator case (den === 0 -> null, T-027 false-band). A real numerator 0 over a
      // real denominator (0/den) stays a legitimate 0%.
      value = (num == null || den == null) ? null : ratioPct(num, den);
    } else {
      const issues = await searchJql(def.jql(f, m), def.searchFields(m), def.cap || 2000);
      value = def.compute(issues, m, { nowMs: Date.now(), filters: f });
    }
    const thresholds = thresholdsOverride || def.thresholds;
    return {
      ok: true,
      id: def.id, name: def.name, description: def.description,
      category: def.category, unit: def.unit, valueShape: def.valueShape ?? 'scalar', direction: def.direction ?? null,
      value, band: band(value, thresholds, def.direction),
      thresholds: thresholds ?? null, target: def.target ?? null,
      drilldownJql: def.drilldownJql ? def.drilldownJql(f, m) : null,
      filters: f, generatedAt: new Date().toISOString(),
    };
  }

  // Scope-aware path — executes queries as the INVOKING USER (asUser). Never as-app.
  const { effective: fieldMap } = await getFieldMapping();

  // Resolve the scope config to a baseJql. The filter path uses asUser via userFetchFilter.
  const scopeResult = await resolveScope(scope, userFetchFilter);

  if (!scopeResult.ok) {
    // Scope resolution failed (bad filterId, bad jql, etc.) — fail-closed to null "no data".
    // Returns ok:true with value:null so the caller can render "no data" rather than an error.
    const thresholds = thresholdsOverride || def.thresholds;
    return {
      ok: true,
      id: def.id, name: def.name, description: def.description,
      category: def.category, unit: def.unit, valueShape: def.valueShape ?? 'scalar', direction: def.direction ?? null,
      value: null, band: null,
      thresholds: thresholds ?? null, target: def.target ?? null,
      drilldownJql: null,
      filters, generatedAt: new Date().toISOString(),
    };
  }

  // Resolve value via pluggable indirection (registry count now; P2: formula source).
  const value = await resolveMetricValue(def, scopeResult.baseJql, dateWindow, fieldMap);
  const thresholds = thresholdsOverride || def.thresholds;

  // Drilldown: thread scope into the drill link so it opens the exact counted issue set.
  // For count metrics: recompose with buildScopedJql (same args as the count call) → the link
  // matches the number. For non-count metrics (P2): suppress — no drill-link mismatch risk.
  const drilldownJql = def.kind === 'count'
    ? buildScopedJql(scopeResult.baseJql, def.jql({}, fieldMap), dateWindow)
    : null;

  return {
    ok: true,
    id: def.id, name: def.name, description: def.description,
    category: def.category, unit: def.unit, valueShape: def.valueShape ?? 'scalar', direction: def.direction ?? null,
    value, band: band(value, thresholds, def.direction),
    thresholds: thresholds ?? null, target: def.target ?? null,
    drilldownJql,
    filters, generatedAt: new Date().toISOString(),
  };
}
