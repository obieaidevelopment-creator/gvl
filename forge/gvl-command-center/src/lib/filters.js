export const MODULES = ['CVI', 'MVL', 'PTF', 'EIA', 'VFD'];

// Strict ISO-8601 calendar date, YYYY-MM-DD. Anchored regex (so it admits ONLY four digits,
// a hyphen, two digits, a hyphen, two digits — nothing else: no quotes, spaces, or JQL
// operators) PLUS a round-trip Date check so impossible dates (2026-13-40, 2023-02-29) are
// rejected too. This is the single source of truth for the date-window injection guard: the
// read-path sink registry.dateClause imports it, and the write-path validateFilter uses it.
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDate(s) {
  if (typeof s !== 'string' || !ISO_DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// A date window is either null/undefined (no window) or { start, end } where both bounds are
// strict ISO dates and start <= end (lexical compare is correct for fixed-width YYYY-MM-DD).
export function isValidDateRange(dr) {
  if (dr === null || dr === undefined) return true;
  if (typeof dr !== 'object' || Array.isArray(dr)) return false;
  const { start, end } = dr;
  if (!isIsoDate(start) || !isIsoDate(end)) return false;
  return start <= end;
}

export function emptyFilter() {
  return { module: null, dateRange: null };
}

export function validateFilter(f) {
  if (!f || typeof f !== 'object') return false;
  const modOk = f.module === null || MODULES.includes(f.module);
  const drOk  = isValidDateRange(f.dateRange);
  return modOk && drOk;
}

export function isEmptyFilter(f) {
  return !f || (f.module == null && f.dateRange == null);
}
