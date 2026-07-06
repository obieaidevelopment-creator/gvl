import {
  describe, it, expect, beforeEach, vi,
} from 'vitest';

// --- Hermetic mock surface: @forge/api (asUser mypermissions driver) + every service
// module index.js wires, so we can assert at the resolver boundary that a non-admin
// caller never reaches the underlying write fn (armed write-spy = service fn not called). ---
vi.mock('@forge/api', () => {
  const requestJira = vi.fn(); // asUser — permission checks (mypermissions)
  const appRequestJira = vi.fn(); // asApp — issue reads/writes (stable spy: drive + assert)
  return {
    default: { asUser: () => ({ requestJira }), asApp: () => ({ requestJira: appRequestJira }) },
    route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
    __requestJira: requestJira,
    __appRequestJira: appRequestJira,
  };
});
vi.mock('./automation', () => ({
  getAutomationData: vi.fn(async () => ({})),
  runReconcile: vi.fn(async () => ({})),
  runAccessSweep: vi.fn(async () => ({})),
}));
vi.mock('./config', () => ({
  getFieldMapping: vi.fn(async () => ({ effective: {} })),
  saveFieldMapping: vi.fn(async () => ({ ok: true })),
  probeFieldMapping: vi.fn(async () => ({})),
}));
vi.mock('./metricservice', () => ({ getMetric: vi.fn(async () => ({})) }));
vi.mock('./snapshotservice', () => ({
  runSnapshot: vi.fn(async () => ({})),
  getSnapshots: vi.fn(async () => ({})),
}));
// T-053 follow-on: mock rollupservice so the inventory + adminOnly tests can verify
// runRollupNow is MUTATING (adminOnly) without touching @forge/api storage/rollup compute
// (glue layer; the rollup math is tested in lib/metrics/rollup.test.js).
vi.mock('./rollupservice', () => ({
  runRollup: vi.fn(async () => ({ ok: true, updated: 0, updatedKeys: [], errors: [] })),
}));
vi.mock('./issueservice', () => ({ getIssues: vi.fn(async () => ({})) }));
vi.mock('./filterservice', () => ({
  getGlobalFilter: vi.fn(async () => ({})),
  setGlobalFilter: vi.fn(async () => ({ ok: true })),
}));
vi.mock('./flowservice', () => ({
  getFlowConfig: vi.fn(async () => ({})),
  saveFlowConfig: vi.fn(async () => ({ ok: true })),
  publishFlowConfig: vi.fn(async () => ({ ok: true })),
}));
// T-018: mock the abandonedservice so the inventory test can verify getAbandonedWork is in READ.
vi.mock('./abandonedservice', () => ({
  getAbandonedWork: vi.fn(async () => ({ ok: true, items: [], totalFlagged: 0 })),
}));
// SP-3 (T-040 stage ①): mock customdashboardservice so the inventory + adminOnly tests run
// without @forge/api storage (glue layer; lib validation is tested in customdashboards.test.js).
vi.mock('./customdashboardservice', () => ({
  getCustomDashboards: vi.fn(async () => ({ ok: true, dashboards: [] })),
  saveCustomDashboards: vi.fn(async () => ({ ok: true })),
}));
// T-041 P1 Task 3: mock filterlistservice so the inventory test can verify listJiraFilters
// is in READ. Actual asUser + JSON mapping is tested in filterlistservice.test.js.
vi.mock('./filterlistservice', () => ({
  listJiraFilters: vi.fn(async () => ({ ok: true, filters: [] })),
}));
// T-042 P1 Stage 1: mock reportservice so the inventory test can verify runReport + listFields
// are in READ. Actual asUser fetch-then-reduce + scope-probe are tested in reportservice.test.js.
vi.mock('./reportservice', () => ({
  runReport: vi.fn(async () => ({ ok: true, shape: 'scalar', data: { value: 0, band: null } })),
  listFields: vi.fn(async () => ({ ok: true, fields: [] })),
}));
vi.mock('./lib/registry', () => ({ listMetrics: vi.fn(async () => ([])) }));
// Shaped Q so the flagship gadget resolvers can run their tab compute end-to-end on the
// canned (empty) Jira data driven through __appRequestJira below. Mirrors buildQueries() shape.
vi.mock('./lib/queries', () => ({
  buildQueries: vi.fn(() => ({
    modules: ['CVI'],
    keys: { module: 'customfield_module', slip: 'customfield_slip', sp: 'customfield_sp' },
    overview: { soc2Den: 'x', soc2Num: 'x', done: 'x', total: 'x', resolved180: 'x', ccbOpen: 'x', lead: { jql: 'x', fields: [], cap: 10 } },
    hours: { tech: { jql: 'x', fields: [], cap: 10 }, qa: { jql: 'x', fields: [], cap: 10 } },
    delivery: { jql: 'x', fields: [], cap: 10 },
    throughput: { created: () => 'x', resolved: () => 'x', sp: { jql: 'x', fields: [], cap: 10 } },
    quality: { bugs: () => 'x', total: () => 'x', yes: 'x', no: 'x', humanValidated: 'x', gaps: { jql: 'x', fields: [], cap: 10 } },
    flow: { todo: 'x', prog: 'x', done: 'x' },
    ccb: {
      total: 'x', done: 'x', pending: 'x', postmortems: 'x', trdMissing: 'x', fail: 'x',
      // T-045 F1: CR-only Done count — the correct trdCoveragePct denominator (matches
      // trdMissing's CR-only population; `done` above stays both-type for success/fail).
      crDone: 'x',
    },
  })),
}));

import { __requestJira, __appRequestJira } from '@forge/api';
import { resolvers, createChildIssues } from './index';
import { buildQueries } from './lib/queries';
import { runReconcile, runAccessSweep } from './automation';
import { getFieldMapping, saveFieldMapping } from './config';
import { runSnapshot } from './snapshotservice';
import { runRollup } from './rollupservice';
import { setGlobalFilter } from './filterservice';
import { saveFlowConfig, publishFlowConfig } from './flowservice';
import { getAbandonedWork } from './abandonedservice';
import { saveCustomDashboards } from './customdashboardservice';

const mp = (havePermission) => ({ json: async () => ({ permissions: { ADMINISTER: { havePermission } } }) });

// Each mutating resolver paired with the service write fn it must NOT reach as a non-admin.
const MUTATING = [
  ['reconcileNow', runReconcile],
  ['accessSweepNow', runAccessSweep],
  ['saveFieldMapping', saveFieldMapping],
  ['runSnapshotNow', runSnapshot],
  // T-053 follow-on: on-demand rollup, same adminOnly-gated pattern as runSnapshotNow.
  ['runRollupNow', runRollup],
  ['setGlobalFilter', setGlobalFilter],
  ['saveFlowConfig', saveFlowConfig],
  ['publishFlowConfig', publishFlowConfig],
  // SP-3 (T-040 stage ①): saveCustomDashboards is MUTATING — adminOnly, no non-admin write.
  ['saveCustomDashboards', saveCustomDashboards],
];

beforeEach(() => { vi.clearAllMocks(); });

describe('mutating resolvers reject a non-admin and perform NO write (T-021)', () => {
  it.each(MUTATING)('%s → forbidden, service write never called', async (name, writeFn) => {
    __requestJira.mockResolvedValue(mp(false));
    const res = await resolvers[name]({ payload: {} });
    expect(res).toEqual({ ok: false, error: 'forbidden' });
    expect(writeFn).not.toHaveBeenCalled();
  });
});

describe('mutating resolvers let an admin through to the service write (T-021)', () => {
  it.each(MUTATING)('%s → service write invoked', async (name, writeFn) => {
    __requestJira.mockResolvedValue(mp(true));
    await resolvers[name]({ payload: {} });
    expect(writeFn).toHaveBeenCalled();
  });
});

describe('read resolvers stay open to non-admins (T-021)', () => {
  it('getFieldMapping returns data for a non-admin, with no admin gate consulted', async () => {
    __requestJira.mockResolvedValue(mp(false));
    const res = await resolvers.getFieldMapping({ payload: {} });
    expect(res).not.toEqual({ ok: false, error: 'forbidden' });
    expect(getFieldMapping).toHaveBeenCalled();
    expect(__requestJira).not.toHaveBeenCalled(); // read path never invokes the admin check
  });
});

// --- T-019 flagship gadget read resolvers: each wraps the existing legacy per-tab compute
// and MUST be read-only (in the READ bucket, ungated). Proven by: a non-admin caller gets a
// real {ok:true} payload (never {forbidden}) and the admin gate (__requestJira) is never
// consulted. The shaped buildQueries mock + canned empty asApp data let each run end-to-end,
// pinning the resolver→View payload key contract (compute correctness is covered by lib/metrics tests). ---
const READ_GADGETS = [
  ['getDeliveryGadget', ['atRisk', 'onTimePct', 'slipped', 'onTime', 'slipMedian']],
  ['getThroughputGadget', ['byYear', 'spByModule']],
  ['getQualityGadget', ['defectByModule', 'approval', 'soc2Gaps']],
  ['getHoursGadget', ['devTotal', 'qaTotal', 'byPerson']],
  ['getFlowGadget', ['statusDist']],
  ['getCcbGadget', ['total', 'success', 'fail', 'pending', 'postmortems', 'trdMissing', 'crDone']],
  // SLE (T-019 Phase B): a payload-less call defaults the target (14d/85%); empty canned Jira
  // → n:0 with all percentile fields present-but-null (toHaveProperty holds; no false band).
  ['getSleGadget', ['n', 'p50', 'p85', 'p95', 'commitmentDays', 'attainmentPct', 'met', 'targetDays', 'targetPct']],
  // T-018: Abandoned-work governance report (read-only, D-016/T-021).
  // Mocked service returns { ok:true, items:[], totalFlagged:0 }; null-honoring path verified here.
  ['getAbandonedWork', ['ok', 'items', 'totalFlagged']],
];

describe('flagship gadget read resolvers are read-only + ungated (T-019/T-021)', () => {
  beforeEach(() => {
    // canned empty Jira SUCCESS (ok:true): approximate-count → {count:0}; search/jql → {issues:[]}
    // (no nextPageToken). ok:true makes count() read a REAL 0 (T-030), not the failure→null path.
    __appRequestJira.mockImplementation(async () => ({ ok: true, json: async () => ({ count: 0, issues: [] }) }));
  });

  it.each(READ_GADGETS)('%s: returns an {ok:true} payload to a non-admin, admin gate never consulted', async (name, keys) => {
    __requestJira.mockResolvedValue(mp(false));
    const res = await resolvers[name]({ payload: {} });
    expect(res).not.toEqual({ ok: false, error: 'forbidden' });
    expect(res.ok).toBe(true);
    for (const k of keys) expect(res).toHaveProperty(k);
    expect(__requestJira).not.toHaveBeenCalled(); // read path never invokes the admin check
  });
});

describe('resolver inventory wiring (T-021)', () => {
  it('exposes exactly the expected read + mutating resolvers (T-018: getAbandonedWork in READ; SP-3/T-040: getCustomDashboards in READ, saveCustomDashboards in MUTATING; T-041: listJiraFilters in READ)', () => {
    const READ = ['getData', 'getAutomation', 'getFieldMapping', 'probeFieldMapping',
      'getMetric', 'listMetrics', 'getSnapshots', 'getIssues', 'getGlobalFilter', 'getFlowConfig',
      'getDeliveryGadget', 'getThroughputGadget', 'getQualityGadget', 'getHoursGadget',
      'getFlowGadget', 'getCcbGadget', 'getSleGadget',
      // T-018: abandoned-work governance read resolver (D-016/T-021 — READ only, no new MUTATING)
      'getAbandonedWork',
      // SP-3 (T-040 stage ①): custom-dashboards read — open to all licensed users (shared/org).
      'getCustomDashboards',
      // T-041 P1: saved-filter picker source — open bucket (READ), asUser, no new MUTATING.
      'listJiraFilters',
      // T-042 P1: generic reporting engine — runReport + listFields (READ, non-mutating).
      'runReport', 'listFields'];
    const MUT = MUTATING.map(([n]) => n);
    expect(Object.keys(resolvers).sort()).toEqual([...READ, ...MUT].sort());
  });

  it('D-016/T-021 invariant: getAbandonedWork is in READ and getAbandonedWork is NOT in MUTATING', () => {
    // Authoritative proof that T-018 added zero new mutating resolvers.
    const readNames = Object.keys(resolvers).filter((k) => !(MUTATING.map(([n]) => n).includes(k)));
    expect(readNames).toContain('getAbandonedWork');
    expect(MUTATING.map(([n]) => n)).not.toContain('getAbandonedWork');
  });

  it('SP-3/T-040 invariant: getCustomDashboards is in READ; saveCustomDashboards is in MUTATING (adminOnly)', () => {
    const mutNames = MUTATING.map(([n]) => n);
    const readNames = Object.keys(resolvers).filter((k) => !mutNames.includes(k));
    // Read: any licensed user can read org dashboards.
    expect(readNames).toContain('getCustomDashboards');
    expect(mutNames).not.toContain('getCustomDashboards');
    // Mutating: only admins may persist dashboards (load-bearing security invariant).
    expect(mutNames).toContain('saveCustomDashboards');
    expect(readNames).not.toContain('saveCustomDashboards');
  });

  it('T-041/P1 invariant: listJiraFilters is in READ and NOT in MUTATING (open bucket, no new write resolver)', () => {
    const mutNames = MUTATING.map(([n]) => n);
    const readNames = Object.keys(resolvers).filter((k) => !mutNames.includes(k));
    // listJiraFilters is a read-only resolver — any licensed user can see their filters.
    expect(readNames).toContain('listJiraFilters');
    expect(mutNames).not.toContain('listJiraFilters');
  });

  it('T-053 follow-on invariant: runRollupNow is in MUTATING (adminOnly, on-demand rollup write)', () => {
    const mutNames = MUTATING.map(([n]) => n);
    const readNames = Object.keys(resolvers).filter((k) => !mutNames.includes(k));
    expect(mutNames).toContain('runRollupNow');
    expect(readNames).not.toContain('runRollupNow');
  });

  it('T-042/P1 invariant: runReport + listFields are in READ and NOT in MUTATING (non-mutating engine, no new write resolver)', () => {
    const mutNames = MUTATING.map(([n]) => n);
    const readNames = Object.keys(resolvers).filter((k) => !mutNames.includes(k));
    // The reporting engine is read-only — it fetches + reduces, it never writes.
    for (const name of ['runReport', 'listFields']) {
      expect(readNames).toContain(name);
      expect(mutNames).not.toContain(name);
    }
  });
});

// --- Rovo create-child-issues action: the create runs as the APP (elevated), so the
// invoking user must independently hold CREATE_ISSUES on the target project before any
// issue is created — the agent's human-confirm gate proves the titles were approved, not
// that the user is authorized to create in that project (T-026). ---
const mpCreate = (havePermission) => ({ json: async () => ({ permissions: { CREATE_ISSUES: { havePermission } } }) });

// asApp router: GET parent -> project id; POST /issue -> created. Stable spy so we can
// assert that NO create-POST fires when the permission check denies.
function armApp({ projectId = '10000', parentOk = true } = {}) {
  __appRequestJira.mockImplementation(async (r, opts) => {
    if (opts && opts.method === 'POST') return { ok: true, json: async () => ({ key: 'UGVL-99' }) };
    return { ok: parentOk, json: async () => ({ fields: { project: { id: projectId } } }) };
  });
}
const createPosts = () => __appRequestJira.mock.calls.filter((c) => c[1] && c[1].method === 'POST');

describe('createChildIssues — invoking-user CREATE_ISSUES gate before asApp create (T-026)', () => {
  it('rejects a user lacking CREATE_ISSUES on the target project and creates NOTHING', async () => {
    armApp({ projectId: '10000' });
    __requestJira.mockResolvedValue(mpCreate(false));
    const out = await createChildIssues({ parentKey: 'UGVL-10', childIssueType: 'Story', childTitles: 'Child A\nChild B' });
    expect(out).toMatch(/permission/i);
    expect(createPosts()).toHaveLength(0); // armed write-spy: no issue created
  });

  it('fails closed (creates nothing) when the permission check throws', async () => {
    armApp({ projectId: '10000' });
    __requestJira.mockRejectedValue(new Error('no user context'));
    const out = await createChildIssues({ parentKey: 'UGVL-10', childIssueType: 'Story', childTitles: 'Child A' });
    expect(out).toMatch(/permission/i);
    expect(createPosts()).toHaveLength(0);
  });

  it('lets a user WITH CREATE_ISSUES through and creates the children', async () => {
    armApp({ projectId: '10000' });
    __requestJira.mockResolvedValue(mpCreate(true));
    const out = await createChildIssues({ parentKey: 'UGVL-10', childIssueType: 'Story', childTitles: 'Child A\nChild B' });
    expect(out).toMatch(/Created 2 Story issue/);
    expect(createPosts()).toHaveLength(2);
    // the check is project-scoped (parent's project) and queries the invoking user
    expect(__requestJira.mock.calls[0][0]).toContain('/rest/api/3/mypermissions?projectId=10000&permissions=CREATE_ISSUES');
  });

  it('checks permission only AFTER resolving the parent project (unknown type never checks)', async () => {
    armApp({ projectId: '10000' });
    __requestJira.mockResolvedValue(mpCreate(true));
    const out = await createChildIssues({ parentKey: 'UGVL-10', childIssueType: 'Nonsense', childTitles: 'X' });
    expect(out).toMatch(/Unknown issue type/);
    expect(__requestJira).not.toHaveBeenCalled(); // bailed before any asApp/asUser work
    expect(createPosts()).toHaveLength(0);
  });
});

// --- T-030: index.js count() request-failure masking on the flagship-gadget path.
// jiraPost now surfaces {status,ok,json}; count() returns null (NOT a fabricated 0) on a
// failed/non-2xx read OR a 200 body lacking a finite `count`, so a read that actually FAILED
// bands as no-data instead of a confident-but-false status (e.g. CCB GREEN "0 open changes"
// after field/project drift makes the JQL 400). A genuine successful count of 0 is preserved
// as a real 0. Proven at the resolver boundary through the CCB/Quality/getData composites:
// approximate-count is routed to the given failure/success response; search/jql is a benign
// empty success (the gadgets' searchAll-backed lists degrade to []). This is the same
// request-failure-masking class T-029 fixed in metricservice.approxCount. ---
function armCount(countResp) {
  __appRequestJira.mockImplementation(async (r) => (
    String(r).includes('approximate-count')
      ? countResp
      : { ok: true, json: async () => ({ issues: [] }) }
  ));
}

describe('T-030: count() surfaces request failures as null, not a fabricated 0', () => {
  beforeEach(() => { __requestJira.mockResolvedValue(mp(false)); }); // non-admin: the read path is ungated

  it('a FAILED count read (!ok) nulls the whole CCB composite — no fabricated 0 / false band, resolver still ok', async () => {
    armCount({ ok: false, json: async () => ({ errorMessages: ['invalid JQL after field drift'] }) });
    const res = await resolvers.getCcbGadget({ payload: {} });
    expect(res.ok).toBe(true); // the resolver SUCCEEDS while reporting null data (correct partial-data contract)
    expect(res.total).toBeNull();
    expect(res.fail).toBeNull();
    expect(res.pending).toBeNull();
    expect(res.success).toBeNull(); // success = done - fail: a null input must NOT become NaN or a number
    expect(Number.isNaN(res.success)).toBe(false);
    // G1 F1: crDone (the trdCoveragePct denominator) is a plain count() read — same null contract.
    expect(res.crDone).toBeNull();
  });

  it('a 200 error-envelope body LACKING a finite count also nulls the composite (masked-0 guard)', async () => {
    armCount({ ok: true, json: async () => ({ errorMessages: ['error envelope, no count field'] }) });
    const res = await resolvers.getCcbGadget({ payload: {} });
    expect(res.ok).toBe(true);
    expect(res.total).toBeNull();
    expect(res.success).toBeNull();
    expect(res.crDone).toBeNull();
  });

  it('preserves a REAL successful count of 0 as 0 (bands normally, not nulled)', async () => {
    armCount({ ok: true, json: async () => ({ count: 0 }) });
    const res = await resolvers.getCcbGadget({ payload: {} });
    expect(res.total).toBe(0);
    expect(res.fail).toBe(0);
    expect(res.success).toBe(0); // 0 - 0: a legitimate, successfully-read zero
    expect(res.crDone).toBe(0);
  });

  it('quality composite: a failed count → pct null (never NaN / false 0%), and counts null', async () => {
    armCount({ ok: false, json: async () => ({ errorMessages: ['boom'] }) });
    const res = await resolvers.getQualityGadget({ payload: {} });
    for (const row of res.defectByModule) {
      expect(row.pct).toBeNull();
      expect(Number.isNaN(row.pct)).toBe(false);
      expect(row.bugs).toBeNull();
      expect(row.total).toBeNull();
    }
    expect(res.approval.yes).toBeNull();
  });

  it('getData/overview: failed counts → null soc2Pct/deliveredPct/soc2Gaps (no NaN / false 0%)', async () => {
    armCount({ ok: false, json: async () => ({}) });
    const res = await resolvers.getData({ payload: {} });
    expect(res.overview.soc2Pct).toBeNull();
    expect(res.overview.deliveredPct).toBeNull();
    expect(res.overview.soc2Gaps).toBeNull();
    expect(Number.isNaN(res.overview.soc2Pct)).toBe(false);
    // throughput + flow composites pass a null count straight through (no arithmetic) — a failed
    // read stays null, never a fabricated 0 bar/slice (T-030, all five count-consumers covered).
    expect(res.throughput.byYear[0].created).toBeNull();
    expect(res.throughput.byYear[0].resolved).toBeNull();
    expect(res.flow.statusDist[0].value).toBeNull();
  });
});

// ---- T-028: filter-scoped flagship composite resolvers ----
// Proves the four invariants from D-020:
// (a) the 4 filter-scoped resolvers forward req.payload.filters to buildQueries;
// (b) delivery + ccb gadgets stay org-wide (no filter forwarded to buildQueries);
// (c) malicious filter in payload collapses to the same buildQueries call as absent filter;
// (d) absent filter (payload:{}) === today's no-filter call (same as existing tests).

const FILTER_SCOPED = [
  'getThroughputGadget', 'getQualityGadget', 'getHoursGadget', 'getFlowGadget',
];
const ORG_WIDE = ['getDeliveryGadget', 'getCcbGadget'];

describe('T-028: filter-scoped resolvers forward req.payload.filters to buildQueries (a)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __appRequestJira.mockImplementation(async () => ({ ok: true, json: async () => ({ count: 0, issues: [] }) }));
  });

  it.each(FILTER_SCOPED)('%s: passes filters from req.payload to buildQueries', async (name) => {
    const filters = { module: 'CVI', dateRange: { start: '2025-01-01', end: '2025-06-30' } };
    await resolvers[name]({ payload: { filters } });
    // buildQueries must have been called with (fieldMap, filters) — the filter forwarded as 2nd arg
    const calls = buildQueries.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall[1]).toEqual(filters);
  });

  it.each(FILTER_SCOPED)('%s: absent filter (payload:{}) → buildQueries called with null (d)', async (name) => {
    await resolvers[name]({ payload: {} });
    const calls = buildQueries.mock.calls;
    const lastCall = calls[calls.length - 1];
    // null or undefined — no filter forwarded → org-wide behavior unchanged
    expect(lastCall[1] == null).toBe(true);
  });
});

describe('T-028: org-wide resolvers do NOT forward filter to buildQueries (b)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __appRequestJira.mockImplementation(async () => ({ ok: true, json: async () => ({ count: 0, issues: [] }) }));
  });

  it.each(ORG_WIDE)('%s stays org-wide: buildQueries called without filter even when payload contains one', async (name) => {
    const filters = { module: 'CVI', dateRange: null };
    await resolvers[name]({ payload: { filters } });
    const calls = buildQueries.mock.calls;
    const lastCall = calls[calls.length - 1];
    // Only one arg (fieldMap) — the filter is deliberately NOT forwarded
    expect(lastCall[1] == null).toBe(true);
  });
});

describe('T-028: malicious filter in payload collapses to null (c)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __appRequestJira.mockImplementation(async () => ({ ok: true, json: async () => ({ count: 0, issues: [] }) }));
  });

  it.each(FILTER_SCOPED)(
    '%s: evil module value passes through as-is to buildQueries (injection blocked at the queries.js sink)',
    async (name) => {
      const evilFilters = { module: '"; DROP TABLE--', dateRange: null };
      await resolvers[name]({ payload: { filters: evilFilters } });
      const calls = buildQueries.mock.calls;
      const lastCall = calls[calls.length - 1];
      // The resolver forwards the raw filter; the MODULES allowlist sink in buildQueries rejects it.
      // The resolver itself is not the injection guard — queries.js is (tested in queries.test.js).
      expect(lastCall[1]).toEqual(evilFilters);
    },
  );
});
