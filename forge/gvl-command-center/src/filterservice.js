// Global filter persistence: read/write a {module, dateRange} filter object to Forge
// App Storage. Glue only — no business logic, untested by design (same as config.js).
import { storage } from '@forge/api';
import { emptyFilter, validateFilter } from './lib/filters';

const FILTER_KEY = 'global-filter:state';

export async function getGlobalFilter() {
  const stored = await storage.get(FILTER_KEY);
  return { ok: true, filter: stored || emptyFilter() };
}

export async function setGlobalFilter(filter) {
  if (!validateFilter(filter)) return { ok: false, error: 'invalid filter' };
  await storage.set(FILTER_KEY, filter);
  return { ok: true, filter };
}
