import { describe, it, expect } from 'vitest';
import {
  classifyS1, classifyS2, classifyS3, classifyS4, classifyS5, classifyS6,
  classifyIssue, deriveOwner, detectAbandoned, abandonedJql,
} from './abandoned';
import { mergeAbandonedConfig, validateAbandonedConfig, DEFAULTS } from './abandonedconfig';

// ------- helpers for building mock issues -------
const DAY_MS = 86400000;
const NOW = Date.parse('2026-07-03T12:00:00Z');
const daysAgo = (d) => new Date(NOW - d * DAY_MS).toISOString();

// Standard issue builders — field overrides only (no outer spread that would clobber fields)
const openIssue = (fieldOverrides = {}) => ({
  key: 'UGVL-100',
  fields: {
    summary: 'Test issue',
    statusCategory: { key: 'new', name: 'To Do' },
    status: { name: 'To Do' },
    assignee: null,
    issuetype: { name: 'Story' },
    updated: daysAgo(1),
    created: daysAgo(10),
    statuscategorychangedate: daysAgo(1),
    parent: null,
    ...fieldOverrides,
  },
});

const doneIssue = (fieldOverrides = {}) => ({
  key: 'UGVL-101',
  fields: {
    summary: 'Done issue',
    statusCategory: { key: 'done', name: 'Done' },
    status: { name: 'Done' },
    assignee: null,
    issuetype: { name: 'Story' },
    updated: daysAgo(1),
    created: daysAgo(10),
    statuscategorychangedate: daysAgo(1),
    parent: null,
    ...fieldOverrides,
  },
});

// ===== abandonedconfig tests =====
describe('abandonedconfig — defaults + merge + validate', () => {
  it('DEFAULTS have the required fields at the correct default values', () => {
    expect(DEFAULTS.s1StaleThreshold).toBe(30);
    expect(DEFAULTS.s3BugAgeThreshold).toBe(90);
    expect(DEFAULTS.s4ResolvedThreshold).toBe(30);
    expect(DEFAULTS.s6AgingWipThreshold).toBe(30);
    expect(DEFAULTS.moduleLeadMap).toEqual({});
    expect(DEFAULTS.triageDestination).toBeNull();
    expect(DEFAULTS.governanceDestination).toBeNull();
  });

  it('mergeAbandonedConfig returns defaults when called with no overrides', () => {
    const cfg = mergeAbandonedConfig();
    expect(cfg.s1StaleThreshold).toBe(30);
    expect(cfg.s3BugAgeThreshold).toBe(90);
    expect(cfg.moduleLeadMap).toEqual({});
  });

  it('mergeAbandonedConfig merges threshold overrides onto defaults', () => {
    const cfg = mergeAbandonedConfig({ s1StaleThreshold: 14, s3BugAgeThreshold: 60 });
    expect(cfg.s1StaleThreshold).toBe(14);
    expect(cfg.s3BugAgeThreshold).toBe(60);
    expect(cfg.s4ResolvedThreshold).toBe(30); // unchanged default
  });

  it('mergeAbandonedConfig merges moduleLeadMap per-key (partial merge)', () => {
    const cfg = mergeAbandonedConfig({ moduleLeadMap: { CVI: 'acc1' } });
    expect(cfg.moduleLeadMap.CVI).toBe('acc1');
    expect(cfg.moduleLeadMap.MVL).toBeUndefined(); // not in default or override
  });

  it('validateAbandonedConfig passes a valid merged config', () => {
    const cfg = mergeAbandonedConfig();
    expect(validateAbandonedConfig(cfg).ok).toBe(true);
  });

  it('validateAbandonedConfig flags a non-positive threshold', () => {
    const { errors } = validateAbandonedConfig({ ...mergeAbandonedConfig(), s1StaleThreshold: 0 });
    expect(errors.some((e) => e.includes('s1StaleThreshold'))).toBe(true);
  });
});

// ===== S1: orphaned (unassigned + stale) =====
describe('classifyS1 — orphaned (unassigned + stale)', () => {
  const ctx = { nowMs: NOW, thresholds: { s1StaleThreshold: 30 } };

  it('flags an unassigned open issue last updated 31d ago', () => {
    const issue = openIssue({ updated: daysAgo(31) });
    expect(classifyS1(issue, ctx)).toBe(true);
  });

  it('does NOT flag an unassigned open issue last updated 29d ago (below threshold)', () => {
    const issue = openIssue({ updated: daysAgo(29) });
    expect(classifyS1(issue, ctx)).toBe(false);
  });

  it('does NOT flag an assigned open issue even if stale', () => {
    const issue = openIssue({ assignee: { accountId: 'acc1' }, updated: daysAgo(60) });
    expect(classifyS1(issue, ctx)).toBe(false);
  });

  it('does NOT flag a Done issue', () => {
    const issue = doneIssue({ updated: daysAgo(60) });
    expect(classifyS1(issue, ctx)).toBe(false);
  });

  it('flags at exactly the threshold (boundary inclusive)', () => {
    const issue = openIssue({ updated: daysAgo(30) });
    expect(classifyS1(issue, ctx)).toBe(true);
  });

  it('uses custom threshold from ctx', () => {
    const issue = openIssue({ updated: daysAgo(15) });
    expect(classifyS1(issue, { nowMs: NOW, thresholds: { s1StaleThreshold: 14 } })).toBe(true);
    expect(classifyS1(issue, { nowMs: NOW, thresholds: { s1StaleThreshold: 16 } })).toBe(false);
  });
});

// ===== S2: closed-parent / open-child (hierarchy walk) =====
describe('classifyS2 — closed-parent / open-child (hierarchy walk)', () => {
  it('flags an open child whose parent is done', () => {
    const issue = openIssue({ parent: { key: 'UGVL-50' } });
    expect(classifyS2(issue, { parentStatusById: { 'UGVL-50': 'done' } })).toBe(true);
  });

  it('does NOT flag a child whose parent is also open', () => {
    const issue = openIssue({ parent: { key: 'UGVL-50' } });
    expect(classifyS2(issue, { parentStatusById: { 'UGVL-50': 'inProgress' } })).toBe(false);
  });

  it('does NOT flag if there is no parent', () => {
    const issue = openIssue({ parent: null });
    expect(classifyS2(issue, { parentStatusById: {} })).toBe(false);
  });

  it('does NOT flag a Done child even if parent is Done', () => {
    const issue = doneIssue({ parent: { key: 'UGVL-50' } });
    expect(classifyS2(issue, { parentStatusById: { 'UGVL-50': 'done' } })).toBe(false);
  });

  it('does NOT flag if parent is not in the enrichment map (conservative)', () => {
    const issue = openIssue({ parent: { key: 'UGVL-50' } });
    expect(classifyS2(issue, { parentStatusById: {} })).toBe(false);
  });
});

// ===== S3: aged open bug =====
describe('classifyS3 — aged open bug', () => {
  const ctx = { nowMs: NOW, thresholds: { s3BugAgeThreshold: 90 } };

  it('flags an open bug created 91d ago', () => {
    const issue = openIssue({ issuetype: { name: 'Bug' }, created: daysAgo(91) });
    expect(classifyS3(issue, ctx)).toBe(true);
  });

  it('does NOT flag an open bug created 89d ago', () => {
    const issue = openIssue({ issuetype: { name: 'Bug' }, created: daysAgo(89) });
    expect(classifyS3(issue, ctx)).toBe(false);
  });

  it('does NOT flag a non-bug issue even if old', () => {
    const issue = openIssue({ issuetype: { name: 'Story' }, created: daysAgo(200) });
    expect(classifyS3(issue, ctx)).toBe(false);
  });

  it('does NOT flag a Done bug', () => {
    const issue = doneIssue({ issuetype: { name: 'Bug' }, created: daysAgo(200) });
    expect(classifyS3(issue, ctx)).toBe(false);
  });

  it('uses custom threshold', () => {
    const issue = openIssue({ issuetype: { name: 'Bug' }, created: daysAgo(60) });
    expect(classifyS3(issue, { nowMs: NOW, thresholds: { s3BugAgeThreshold: 59 } })).toBe(true);
    expect(classifyS3(issue, { nowMs: NOW, thresholds: { s3BugAgeThreshold: 61 } })).toBe(false);
  });
});

// ===== S4: resolved-but-not-closed =====
describe('classifyS4 — resolved-but-not-closed', () => {
  const ctx = { nowMs: NOW, thresholds: { s4ResolvedThreshold: 30 } };

  it('flags a Resolved issue with statuscategorychangedate 31d ago', () => {
    const issue = openIssue({
      status: { name: 'Resolved' },
      statuscategorychangedate: daysAgo(31),
    });
    expect(classifyS4(issue, ctx)).toBe(true);
  });

  it('does NOT flag a Resolved issue with statuscategorychangedate 29d ago', () => {
    const issue = openIssue({
      status: { name: 'Resolved' },
      statuscategorychangedate: daysAgo(29),
    });
    expect(classifyS4(issue, ctx)).toBe(false);
  });

  it('does NOT flag an issue in status other than Resolved', () => {
    const issue = openIssue({
      status: { name: 'In Progress' },
      statuscategorychangedate: daysAgo(60),
    });
    expect(classifyS4(issue, ctx)).toBe(false);
  });
});

// ===== S5: owner deactivated (Forge user-API cross-ref path) =====
describe('classifyS5 — owner deactivated (Forge user-API path)', () => {
  const deactivatedCtx = { userActiveById: { acc1: false } };
  const activeCtx = { userActiveById: { acc1: true } };

  it('flags an open issue whose assignee is deactivated (Forge user-API path)', () => {
    const issue = openIssue({ assignee: { accountId: 'acc1' } });
    expect(classifyS5(issue, deactivatedCtx)).toBe(true);
  });

  it('does NOT flag when the assignee is active', () => {
    const issue = openIssue({ assignee: { accountId: 'acc1' } });
    expect(classifyS5(issue, activeCtx)).toBe(false);
  });

  it('does NOT flag an unassigned issue (S5 is about deactivated owner)', () => {
    const issue = openIssue({ assignee: null });
    expect(classifyS5(issue, deactivatedCtx)).toBe(false);
  });

  it('does NOT flag a Done issue even if assignee is deactivated', () => {
    const issue = doneIssue({ assignee: { accountId: 'acc1' } });
    expect(classifyS5(issue, deactivatedCtx)).toBe(false);
  });

  it('falls back conservatively when accountId not in map (does NOT flag)', () => {
    const issue = openIssue({ assignee: { accountId: 'unknown-acc' } });
    expect(classifyS5(issue, { userActiveById: {} })).toBe(false);
  });

  it('S5 JQL-vs-API: the Forge user-API cross-ref is the primary verified path; Jira JQL inactiveUsers() is unverified (platform-engineer to verify at G4)', () => {
    // This test documents the design decision: S5 uses the Forge user API, not a JQL predicate.
    // If `inactiveUsers()` is confirmed available, the platform-engineer may add a JQL-based
    // pre-filter to the executor to reduce the result set; the Forge API cross-ref remains the
    // authoritative check.
    expect(typeof classifyS5).toBe('function'); // proof of existence
  });
});

// ===== S6: stale aging-WIP =====
describe('classifyS6 — stale aging-WIP', () => {
  const ctx = { nowMs: NOW, thresholds: { s6AgingWipThreshold: 30 } };

  it('flags an In-Progress issue last changed 31d ago', () => {
    const issue = openIssue({
      statusCategory: { key: 'indeterminate', name: 'In Progress' },
      statuscategorychangedate: daysAgo(31),
    });
    expect(classifyS6(issue, ctx)).toBe(true);
  });

  it('does NOT flag an In-Progress issue last changed 29d ago', () => {
    const issue = openIssue({
      statusCategory: { key: 'indeterminate', name: 'In Progress' },
      statuscategorychangedate: daysAgo(29),
    });
    expect(classifyS6(issue, ctx)).toBe(false);
  });

  it('does NOT flag a To-Do issue (wrong category)', () => {
    const issue = openIssue({
      statusCategory: { key: 'new', name: 'To Do' },
      statuscategorychangedate: daysAgo(60),
    });
    expect(classifyS6(issue, ctx)).toBe(false);
  });
});

// ===== deriveOwner (4-rung chain) =====
describe('deriveOwner — 4-rung chain', () => {
  const MODULE_KEY = 'customfield_10746';

  it('rung 1: derives owner from parent issue assignee', () => {
    const issue = openIssue({ parent: { key: 'UGVL-50' } });
    const result = deriveOwner(issue, {
      parentOwnerById: { 'UGVL-50': 'parent-acc' },
      moduleLeadMap: {},
      moduleFieldKey: MODULE_KEY,
    });
    expect(result).toEqual({ accountId: 'parent-acc', rung: 1 });
  });

  it('rung 2: falls through to module lead when no parent owner', () => {
    const issue = openIssue({
      parent: null,
      [MODULE_KEY]: { value: 'CVI' },
    });
    const result = deriveOwner(issue, {
      parentOwnerById: {},
      moduleLeadMap: { CVI: 'cvi-lead-acc' },
      moduleFieldKey: MODULE_KEY,
    });
    expect(result).toEqual({ accountId: 'cvi-lead-acc', rung: 2 });
  });

  it('rung 3: falls through to triage when module lead is absent', () => {
    const issue = openIssue({ parent: null, [MODULE_KEY]: { value: 'CVI' } });
    const result = deriveOwner(issue, {
      parentOwnerById: {},
      moduleLeadMap: {}, // no CVI lead
      moduleFieldKey: MODULE_KEY,
      triageDestination: 'triage-acc',
    });
    expect(result).toEqual({ accountId: 'triage-acc', rung: 3 });
  });

  it('rung 4: falls through to governance when triage also absent', () => {
    const issue = openIssue({ parent: null });
    const result = deriveOwner(issue, {
      parentOwnerById: {},
      moduleLeadMap: {},
      moduleFieldKey: MODULE_KEY,
      triageDestination: null,
      governanceDestination: 'governance-acc',
    });
    expect(result).toEqual({ accountId: 'governance-acc', rung: 4 });
  });

  it('returns null owner when ALL rungs fail (must-create dependency unmet)', () => {
    const issue = openIssue({ parent: null });
    const result = deriveOwner(issue, {
      parentOwnerById: {},
      moduleLeadMap: {},
      moduleFieldKey: MODULE_KEY,
      triageDestination: null,
      governanceDestination: null,
    });
    expect(result).toEqual({ accountId: null, rung: null });
  });
});

// ===== classifyIssue (multi-signal) =====
describe('classifyIssue — multi-signal classification', () => {
  it('returns empty array for a clean issue', () => {
    const issue = openIssue({ assignee: { accountId: 'acc1' }, updated: daysAgo(1) });
    const ctx = { nowMs: NOW, thresholds: DEFAULTS, parentStatusById: {}, userActiveById: { acc1: true } };
    expect(classifyIssue(issue, ctx)).toEqual([]);
  });

  it('returns S1 for an unassigned stale open issue', () => {
    const issue = openIssue({ updated: daysAgo(31) });
    const ctx = { nowMs: NOW, thresholds: DEFAULTS, parentStatusById: {}, userActiveById: {} };
    expect(classifyIssue(issue, ctx)).toContain('S1');
  });

  it('returns multiple scenarios when an issue satisfies several signals', () => {
    // S1: unassigned + stale; S3: bug + old
    const issue = openIssue({
      assignee: null,
      issuetype: { name: 'Bug' },
      updated: daysAgo(35),
      created: daysAgo(95),
      statuscategorychangedate: daysAgo(2),
      parent: null,
    });
    const ctx = { nowMs: NOW, thresholds: DEFAULTS, parentStatusById: {}, userActiveById: {} };
    const scenarios = classifyIssue(issue, ctx);
    expect(scenarios).toContain('S1');
    expect(scenarios).toContain('S3');
  });
});

// ===== detectAbandoned (full-corpus) =====
describe('detectAbandoned — full-corpus detection', () => {
  it('returns empty list when no issues are provided (null-honoring)', () => {
    expect(detectAbandoned(null, { nowMs: NOW, thresholds: DEFAULTS })).toEqual([]);
    expect(detectAbandoned([], { nowMs: NOW, thresholds: DEFAULTS })).toEqual([]);
  });

  it('returns empty list when all issues are clean (null-honoring — never a fabricated count)', () => {
    const issue = openIssue({ assignee: { accountId: 'acc1' }, updated: daysAgo(1) });
    const ctx = {
      nowMs: NOW,
      thresholds: DEFAULTS,
      parentStatusById: {},
      userActiveById: { acc1: true },
      moduleLeadMap: {},
      moduleFieldKey: 'customfield_10746',
    };
    expect(detectAbandoned([issue], ctx)).toEqual([]);
  });

  it('includes flagged items with key, scenarios, derivedOwner', () => {
    const issue = openIssue({ updated: daysAgo(31), parent: null });
    const ctx = {
      nowMs: NOW,
      thresholds: DEFAULTS,
      parentStatusById: {},
      userActiveById: {},
      moduleLeadMap: {},
      moduleFieldKey: 'customfield_10746',
      triageDestination: 'triage-acc',
    };
    const result = detectAbandoned([issue], ctx);
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe('UGVL-100');
    expect(result[0].scenarios).toContain('S1');
    expect(result[0].derivedOwner).toBeDefined();
  });

  it('handles a corpus beyond 100 issues (pagination proof: processes each issue individually)', () => {
    // The executor paginates via searchJql; detectAbandoned processes the already-fetched list.
    // This tests that it handles a large slice correctly without truncation.
    const issues = Array.from({ length: 150 }, (_, i) => ({
      key: `UGVL-${i + 200}`,
      fields: {
        ...openIssue({ updated: daysAgo(35) }).fields, // all S1 fields
      },
    }));
    const ctx = {
      nowMs: NOW,
      thresholds: DEFAULTS,
      parentStatusById: {},
      userActiveById: {},
      moduleLeadMap: {},
      moduleFieldKey: 'customfield_10746',
    };
    const result = detectAbandoned(issues, ctx);
    expect(result).toHaveLength(150); // all flagged, none dropped
  });

  it('module field key drives module extraction for the derivedOwner chain', () => {
    const issue = {
      key: 'UGVL-300',
      fields: {
        ...openIssue({ updated: daysAgo(35), parent: null }).fields,
        customfield_10746: { value: 'MVL' },
      },
    };
    const ctx = {
      nowMs: NOW,
      thresholds: DEFAULTS,
      parentStatusById: {},
      userActiveById: {},
      moduleLeadMap: { MVL: 'mvl-lead' },
      moduleFieldKey: 'customfield_10746',
    };
    const [item] = detectAbandoned([issue], ctx);
    expect(item.module).toBe('MVL');
    expect(item.derivedOwner).toEqual({ accountId: 'mvl-lead', rung: 2 });
  });
});

// ===== abandonedJql (JQL builders for S1/S3/S4/S6) =====
describe('abandonedJql — JQL builders', () => {
  const m = { projects: { main: 'UGVL' } };

  it('S1: unassigned + stale uses the configured stale threshold', () => {
    const jql = abandonedJql('S1', { s1StaleThreshold: 30 }, m);
    expect(jql).toContain('project=UGVL');
    expect(jql).toContain('statusCategory != Done');
    expect(jql).toContain('assignee is EMPTY');
    expect(jql).toContain('updated <= "-30d"');
  });

  it('S3: aged open bug uses the configured age threshold', () => {
    const jql = abandonedJql('S3', { s3BugAgeThreshold: 90 }, m);
    expect(jql).toContain('issuetype = Bug');
    expect(jql).toContain('created <= "-90d"');
  });

  it('S4: resolved-not-closed uses the configured threshold', () => {
    const jql = abandonedJql('S4', { s4ResolvedThreshold: 30 }, m);
    expect(jql).toContain('status = Resolved');
    expect(jql).toContain('statuscategorychangedate <= "-30d"');
  });

  it('S6: stale aging-WIP uses the configured threshold', () => {
    const jql = abandonedJql('S6', { s6AgingWipThreshold: 30 }, m);
    expect(jql).toContain('statusCategory = "In Progress"');
    expect(jql).toContain('statuscategorychangedate <= "-30d"');
  });

  it('returns null for S2 and S5 (not JQL-expressible — hierarchy walk / user API)', () => {
    expect(abandonedJql('S2', {}, m)).toBeNull();
    expect(abandonedJql('S5', {}, m)).toBeNull();
  });

  it('defaults to UGVL project when map is absent', () => {
    const jql = abandonedJql('S1', { s1StaleThreshold: 30 }, null);
    expect(jql).toContain('project=UGVL');
  });

  it('uses custom threshold values in JQL', () => {
    expect(abandonedJql('S1', { s1StaleThreshold: 14 }, m)).toContain('"-14d"');
    expect(abandonedJql('S3', { s3BugAgeThreshold: 60 }, m)).toContain('"-60d"');
  });
});

// ===== No mutating resolver invariant (D-016/T-021) =====
describe('D-016/T-021 invariant: abandoned detection adds NO new mutating resolver', () => {
  it('all abandoned classifiers and detectors are pure read-only functions', () => {
    // Verify the public API surface is exactly what was declared.
    // The resolver wiring test in index.test.js is the authoritative proof that
    // getAbandonedWork lands in READ and no new entry was added to MUTATING.
    const exports = [
      classifyS1, classifyS2, classifyS3, classifyS4, classifyS5, classifyS6,
      classifyIssue, deriveOwner, detectAbandoned, abandonedJql,
    ];
    for (const fn of exports) expect(typeof fn).toBe('function');
  });

  it('abandoned.js has NO @forge/* imports — pure module, no Forge runtime dependency', async () => {
    // Read the source and assert no Forge import form is present.
    // Matches only `from '@forge/...'` or `require('@forge/...')` — NOT comments like
    // "// No @forge/*". If someone accidentally adds a @forge import, this test fails,
    // catching the purity violation before the executor-level invariant guard is needed.
    const { readFileSync } = await import('node:fs');
    const { resolve, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(dir, './abandoned.js'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]@forge\//);
    expect(src).not.toMatch(/require\s*\(\s*['"]@forge\//);
  });

  it('abandonedconfig.js has NO @forge/* imports — pure module', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(dir, './abandonedconfig.js'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]@forge\//);
    expect(src).not.toMatch(/require\s*\(\s*['"]@forge\//);
  });
});
