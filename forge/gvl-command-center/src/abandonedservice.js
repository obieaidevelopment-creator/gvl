// Abandoned-work detection executor (T-018 Forge detection half).
// Thin @forge/api glue over the pure detection logic in src/lib/abandoned.js.
// Runs as a scheduled trigger (weekly) — reads Jira + user API, computes all 6
// signals (S1–S6), stores the flagged-item snapshot in storage:app for the
// getAbandonedWork resolver and the native-automation nudge interface.
//
// READ-ONLY: this executor reads Jira + user data and writes to storage:app.
// It performs NO Jira mutations (no comment, no assign, no transition).
// Per D-016/T-021: all new resolvers wired from this service go in READ only.
//
// S5 deactivated-owner path: the Forge user API (/rest/api/3/user?accountId=...)
// is the primary path. The Jira JQL predicate `inactiveUsers()` is unverified at
// time of writing — the platform-engineer must verify it at G4. If confirmed
// available, a JQL pre-filter could reduce the S5 candidate set; the user-API
// cross-ref remains the authoritative active-state check.
//
// Full-corpus / beyond-100-rows: the standard native-automation `lookup.issues`
// endpoint caps at 100. This executor uses the paginated REST search/jql endpoint
// (nextPageToken-based) via lib.searchJql, lifting the 100-row cap. Each signal's
// candidate set is paginated; the full list is passed to the pure detector.
import { storage, route } from '@forge/api';
import { jira, searchJql, searchJqlSafe } from './lib';
import { getFieldMapping } from './config';
import { customfieldKey } from './lib/fieldmap';
import { detectAbandoned, abandonedJql } from './lib/abandoned';
import { mergeAbandonedConfig, DEFAULTS } from './lib/abandonedconfig';

const ABANDONED_KEY = 'abandoned:snapshot';
const ABANDONED_CONFIG_KEY = 'config:abandoned';

// -------- Config I/O --------

async function loadConfig() {
  const overrides = (await storage.get(ABANDONED_CONFIG_KEY)) || {};
  const cfg = mergeAbandonedConfig(overrides);
  // Coerce numeric thresholds — defense-in-depth for string-typed storage values.
  // Fall back to the default if the stored value is not a positive finite number.
  const NUM_KEYS = ['s1StaleThreshold', 's3BugAgeThreshold', 's4ResolvedThreshold', 's6AgingWipThreshold', 'escalationThreshold'];
  for (const k of NUM_KEYS) {
    const n = Number(cfg[k]);
    cfg[k] = (Number.isFinite(n) && n > 0) ? Math.floor(n) : DEFAULTS[k];
  }
  return cfg;
}

// -------- Jira fetch helpers --------

// Fetch the active-state of a set of accountIds via the Forge user API.
// Returns { [accountId]: boolean } (true = active). Non-2xx or missing account
// → excluded from map (caller defaults to "treat as active").
async function fetchUserActiveMap(accountIds) {
  const map = {};
  // Deduplicate
  const unique = [...new Set(accountIds.filter(Boolean))];
  // Parallel batches of 20 (avoid hitting rate limits)
  const BATCH = 20;
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = unique.slice(i, i + BATCH);
    await Promise.all(batch.map(async (id) => {
      const r = await jira('GET', route`/rest/api/3/user?accountId=${id}`);
      if (r.ok && r.json && typeof r.json.active === 'boolean') {
        map[id] = r.json.active;
      }
      // If fetch fails → not in map → conservative default (treat as active)
    }));
  }
  return map;
}

// Fetch all parents for a set of parent keys and return statusCategory map.
// Returns { [key]: 'done' | 'inProgress' | 'todo' }.
async function fetchParentStatusMap(parentKeys) {
  const map = {};
  const unique = [...new Set(parentKeys.filter(Boolean))];
  if (!unique.length) return map;
  // Batch-fetch parents by JQL `key in (...)` — avoids N individual GET calls.
  const BATCH = 50;
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = unique.slice(i, i + BATCH);
    const jql = `key in (${batch.join(',')})`;
    const issues = await searchJql(jql, ['statusCategory'], batch.length);
    for (const iss of issues) {
      const k = iss.key;
      const cat = iss.fields && iss.fields.statusCategory && iss.fields.statusCategory.key;
      if (cat === 'done') map[k] = 'done';
      else if (cat === 'indeterminate') map[k] = 'inProgress';
      else map[k] = 'todo';
    }
  }
  return map;
}

// Fetch the owner (assignee or reporter) of a set of parent keys.
// Returns { [key]: accountId | null }.
async function fetchParentOwnerMap(parentKeys) {
  const map = {};
  const unique = [...new Set(parentKeys.filter(Boolean))];
  if (!unique.length) return map;
  const BATCH = 50;
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = unique.slice(i, i + BATCH);
    const jql = `key in (${batch.join(',')})`;
    const issues = await searchJql(jql, ['assignee', 'reporter'], batch.length);
    for (const iss of issues) {
      const f = iss.fields || {};
      const owner = (f.assignee && f.assignee.accountId) || (f.reporter && f.reporter.accountId) || null;
      map[iss.key] = owner;
    }
  }
  return map;
}

// -------- Main detection executor --------

// Runs the full abandoned-work detection sweep and stores the snapshot.
// Called by the weekly scheduled trigger. Returns a summary of the run.
//
// Null-honoring (Blocker 1 fix): any non-ok signal read → snapshot is marked degraded
// so the UI can distinguish a failed read from a genuine all-clear. Prior good snapshots
// are preserved (not silently overwritten with a fabricated 0). Mirror T-029/T-030.
export async function runAbandonedDetection(nowMs = Date.now()) {
  const cfg = await loadConfig();
  const { effective: m } = await getFieldMapping();

  const moduleFieldKey = customfieldKey(m.customFields.module);
  const baseFields = [
    'summary', 'statusCategory', 'status', 'assignee', 'issuetype',
    'updated', 'created', 'statuscategorychangedate', 'parent', moduleFieldKey,
  ];

  // ---- Fetch candidates for JQL-expressible signals (S1/S3/S4/S6) ----
  // Uses searchJqlSafe (returns { ok, issues, error }) so a 400 (e.g. "Resolved" name
  // mismatch on S4) is distinguishable from a genuine empty result.
  const CAP = 5000; // generous per-signal cap for full-corpus
  const [s1Result, s3Result, s4Result, s6Result] = await Promise.all([
    searchJqlSafe(abandonedJql('S1', cfg, m), baseFields, CAP),
    searchJqlSafe(abandonedJql('S3', cfg, m), baseFields, CAP),
    searchJqlSafe(abandonedJql('S4', cfg, m), baseFields, CAP),
    searchJqlSafe(abandonedJql('S6', cfg, m), baseFields, CAP),
  ]);

  // ---- Fetch all open issues for S2 (hierarchy walk) and S5 (user API) ----
  // S2: all open issues with a parent (any statusCategory != Done + has parent)
  const s2s5Jql = `project=${m.projects.main} AND statusCategory != Done`;
  const s2s5Result = await searchJqlSafe(s2s5Jql, baseFields, CAP);

  // ---- Collect read failures ----
  const signalErrors = [];
  if (!s1Result.ok) signalErrors.push('S1');
  if (!s3Result.ok) signalErrors.push('S3');
  if (!s4Result.ok) signalErrors.push('S4');
  if (!s6Result.ok) signalErrors.push('S6');
  if (!s2s5Result.ok) signalErrors.push('S2', 'S5');

  // ---- On any read failure: write degraded snapshot (preserve prior data) ----
  // Never overwrite a prior good snapshot with a freshly-dated confident 0.
  if (signalErrors.length > 0) {
    const prior = (await storage.get(ABANDONED_KEY)) || null;
    const lastAttemptAt = new Date(nowMs).toISOString();
    const degradedSnapshot = prior
      ? { ...prior, degraded: true, lastAttemptAt, signalErrors }
      : {
          degraded: true,
          totalFlagged: null,
          items: [],
          scenarioCounts: { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
          generatedAt: null,
          thresholds: null,
          lastAttemptAt,
          signalErrors,
        };
    await storage.set(ABANDONED_KEY, degradedSnapshot);
    return { ok: false, degraded: true, signalErrors };
  }

  const s1Issues = s1Result.issues;
  const s3Issues = s3Result.issues;
  const s4Issues = s4Result.issues;
  const s6Issues = s6Result.issues;
  const allOpenIssues = s2s5Result.issues;

  // ---- Build enrichment maps ----
  // Parent status (S2): collect unique parent keys from all open issues
  const parentKeys = [...new Set(
    allOpenIssues
      .map((i) => i.fields && i.fields.parent && i.fields.parent.key)
      .filter(Boolean),
  )];
  const parentStatusById = await fetchParentStatusMap(parentKeys);
  const parentOwnerById = await fetchParentOwnerMap(parentKeys);

  // Assignee ids (S5): collect from allOpenIssues
  const assigneeIds = [...new Set(
    allOpenIssues
      .map((i) => i.fields && i.fields.assignee && i.fields.assignee.accountId)
      .filter(Boolean),
  )];
  const userActiveById = await fetchUserActiveMap(assigneeIds);

  // ---- Merge all candidate issues (dedup by key) ----
  const seen = new Set();
  const allIssues = [];
  for (const i of [...s1Issues, ...s3Issues, ...s4Issues, ...s6Issues, ...allOpenIssues]) {
    if (!seen.has(i.key)) {
      seen.add(i.key);
      allIssues.push(i);
    }
  }

  // ---- Build detection context ----
  const ctx = {
    nowMs,
    thresholds: cfg,
    parentStatusById,
    parentOwnerById,
    userActiveById,
    moduleLeadMap: cfg.moduleLeadMap,
    moduleFieldKey,
    triageDestination: cfg.triageDestination,
    governanceDestination: cfg.governanceDestination,
  };

  // ---- Run pure detection ----
  const flaggedItems = detectAbandoned(allIssues, ctx);

  // ---- Per-scenario summary ----
  const scenarioCounts = { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 };
  for (const item of flaggedItems) {
    for (const s of item.scenarios) {
      if (s in scenarioCounts) scenarioCounts[s] += 1;
    }
  }

  const snapshot = {
    generatedAt: new Date(nowMs).toISOString(),
    totalFlagged: flaggedItems.length,
    scenarioCounts,
    items: flaggedItems,
    // Thresholds used in this run (for the nudge consumer to cross-check)
    thresholds: {
      s1StaleThreshold: cfg.s1StaleThreshold,
      s3BugAgeThreshold: cfg.s3BugAgeThreshold,
      s4ResolvedThreshold: cfg.s4ResolvedThreshold,
      s6AgingWipThreshold: cfg.s6AgingWipThreshold,
    },
  };

  await storage.set(ABANDONED_KEY, snapshot);
  return { ok: true, generatedAt: snapshot.generatedAt, totalFlagged: snapshot.totalFlagged, scenarioCounts };
}

// Scheduled trigger handler (manifest: gvl-abandoned-detection — weekly).
export async function scheduledAbandonedDetection() {
  return runAbandonedDetection();
}

// Resolver: return the stored snapshot for the gadget/console report.
// Empty snapshot → { ok: true, items: [], totalFlagged: 0 } (null-honoring).
export async function getAbandonedWork() {
  const snapshot = await storage.get(ABANDONED_KEY);
  if (!snapshot) {
    return {
      ok: true,
      items: [],
      totalFlagged: 0,
      scenarioCounts: { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
      generatedAt: null,
      thresholds: null,
    };
  }
  return { ok: true, ...snapshot };
}
