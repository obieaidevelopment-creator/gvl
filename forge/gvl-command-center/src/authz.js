// Admin authorization for mutating resolvers (T-021).
//
// Mutating Command Center resolvers (save flow/field/filter config, run reconcile/
// snapshot/access sweeps) write app-global Forge storage or Jira config and must be
// limited to Jira admins — the globalPage/projectPage modules are reachable by ANY
// licensed user, so the resolver guard is the real protection. Read-only resolvers
// stay open to everyone.
//
// The check queries the INVOKING USER's own permission via asUser() (NOT the app's
// asApp(), which would always be an admin). It fails CLOSED: any error, missing
// context, malformed response, or non-admin → not authorized. Mirrors the existing
// per-issue authz idiom in prd.js (asUser mypermissions), but for global ADMINISTER.
import api, { route } from '@forge/api';

// True iff the calling user holds Jira global ADMINISTER. Fail-closed on any failure.
// No context argument is needed: asUser() is bound to the invoking user's context, and
// if that context is absent/invalid the call throws and we reject (fail closed).
export async function requireAdmin() {
  try {
    const res = await api.asUser().requestJira(
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
      { headers: { Accept: 'application/json' } },
    );
    const j = await res.json().catch(() => null);
    return !!(j && j.permissions && j.permissions.ADMINISTER && j.permissions.ADMINISTER.havePermission === true);
  } catch (e) {
    return false;
  }
}

// Wrap a mutating resolver so only Jira admins can invoke it. A non-admin (or any
// permission-check failure) gets a structured forbidden response and the wrapped
// resolver is NEVER called — so no write occurs. Applied at the resolver-wiring
// boundary only; the service functions stay unguarded so the scheduled/trigger
// handlers that call them directly keep working.
export function adminOnly(fn) {
  return async (req) => {
    if (!(await requireAdmin())) return { ok: false, error: 'forbidden' };
    return fn(req);
  };
}
