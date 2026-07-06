// Field-mapping config: persisted overrides on top of the sandbox defaults, plus a
// live "does this field exist in Jira?" probe. Thin glue over the pure helpers in
// lib/fieldmap.js — kept out of lib/ because it touches @forge/api (storage + REST).
import { storage, route } from '@forge/api';
import { jira } from './lib';
import {
  DEFAULT_FIELD_MAP,
  mergeFieldMap,
  validateFieldMap,
  reconcileProbe,
} from './lib/fieldmap';

const FIELDMAP_KEY = 'config:fieldmap';

// Effective map = defaults + persisted overrides. Returns all three so the Configure
// UI (Phase 1D) can show current values, which are overridden, and reset-to-default.
export async function getFieldMapping() {
  const overrides = (await storage.get(FIELDMAP_KEY)) || {};
  return { defaults: DEFAULT_FIELD_MAP, overrides, effective: mergeFieldMap(overrides) };
}

// Validate the merged shape, then persist the RAW overrides (not the merged map, so
// future default changes still flow through). On invalid shape, persist nothing.
export async function saveFieldMapping(overrides) {
  const o = overrides || {};
  const effective = mergeFieldMap(o);
  const { ok, errors } = validateFieldMap(effective);
  if (!ok) return { ok: false, errors };
  await storage.set(FIELDMAP_KEY, o);
  return { ok: true, effective };
}

// Probe each mapped custom field against GET /rest/api/3/field. Returns the
// reconcileProbe result ({ ok, present, missing }).
export async function probeFieldMapping() {
  const { effective } = await getFieldMapping();
  const r = await jira('GET', route`/rest/api/3/field`);
  const fields = r.ok && Array.isArray(r.json) ? r.json : [];
  const existingKeys = fields.map((f) => f.id);
  return reconcileProbe(effective, existingKeys);
}
