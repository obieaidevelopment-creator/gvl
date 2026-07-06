import {
  describe, it, expect, beforeEach, vi,
} from 'vitest';

// --- Hermetic mock surface (T-026) ---
// @forge/resolver: capture each resolver fn so we can invoke it by name. The prd
// resolvers aren't individually exported; getDefinitions() returns our captured map.
vi.mock('@forge/resolver', () => {
  class FakeResolver {
    constructor() { this.defs = {}; }

    define(name, fn) { this.defs[name] = fn; return this; }

    getDefinitions() { return this.defs; }
  }
  return { default: FakeResolver };
});

// @forge/api: drive asUser().requestJira (the per-issue EDIT_ISSUES check) and fetch
// (the PRD-doc download inside syncOne). Exposed as named hooks so tests can arm them.
vi.mock('@forge/api', () => {
  const requestJira = vi.fn();
  const fetchFn = vi.fn();
  return {
    default: { asUser: () => ({ requestJira }) },
    route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
    fetch: fetchFn,
    __requestJira: requestJira,
    __fetch: fetchFn,
  };
});

// ./lib: jira() is the app's (asApp) read/write path — the armed WRITE-SPY. When a gate
// rejects, jira MUST never be called (no read, no write occurs).
vi.mock('./lib', () => ({
  jira: vi.fn(),
  logEvent: vi.fn(),
}));

// ./prd_parse.mjs: deterministic parse so the authorized sync path can complete.
vi.mock('./prd_parse.mjs', () => ({
  parsePrd: vi.fn(() => ({ summaryText: 'S', acceptanceItems: ['a1'], goals: 'G' })),
  toAdf: vi.fn((t) => ({ type: 'doc', version: 1, content: [], _t: t })),
}));

import { __requestJira, __fetch } from '@forge/api';
import { jira } from './lib';
import { prdResolver, canEditIssue } from './prd';

// mypermissions response shape for the per-issue EDIT_ISSUES check.
const edit = (havePermission) => ({ json: async () => ({ permissions: { EDIT_ISSUES: { havePermission } } }) });
// A panel-resolver request: issue key in context.extension, accountId in context.
const req = (payload = {}, key = 'UGVL-1') => ({
  context: { extension: { issue: { key } }, accountId: 'acct-1' },
  payload,
});
const GOOG = 'https://docs.google.com/document/d/abc123';

// jira(method, route) router: GET property -> state; GET (fields) -> PRD url; PUT/POST -> ok.
function armJira({ state = {}, prdUrl = null } = {}) {
  jira.mockImplementation(async (method, r) => {
    if (method === 'GET' && /\/properties\//.test(r)) return { status: 200, ok: true, json: { value: state } };
    if (method === 'GET') return { status: 200, ok: true, json: { fields: { customfield_10700: prdUrl } } };
    return { status: 204, ok: true, json: {} }; // setState PUT, field-write PUT, addComment POST
  });
}
// Any field write to the issue itself (PUT /issue/UGVL-1 with a fields body).
const issueWrites = () => jira.mock.calls.filter(
  (c) => c[0] === 'PUT' && /\/rest\/api\/3\/issue\/UGVL-1$/.test(c[1]) && c[2] && c[2].fields,
);
// The PRD-URL custom-field write specifically (generate's issue-content mutation).
const fieldWrites = () => issueWrites().filter((c) => 'customfield_10700' in c[2].fields);
const stateWrites = () => jira.mock.calls.filter((c) => c[0] === 'PUT' && /\/properties\//.test(c[1]));

beforeEach(() => {
  vi.clearAllMocks();
  __fetch.mockResolvedValue({ ok: true, status: 200, text: async () => 'PRD body text' });
});

describe('canEditIssue — per-issue EDIT_ISSUES check (asUser, fail-closed)', () => {
  it('true when the invoking user holds EDIT_ISSUES on the issue', async () => {
    __requestJira.mockResolvedValue(edit(true));
    expect(await canEditIssue('UGVL-1')).toBe(true);
    // queries the INVOKING USER (asUser) mypermissions for THIS issue + EDIT_ISSUES
    expect(__requestJira).toHaveBeenCalledTimes(1);
    expect(__requestJira.mock.calls[0][0]).toContain('/rest/api/3/mypermissions?issueKey=UGVL-1&permissions=EDIT_ISSUES');
  });

  it('false when the user lacks EDIT_ISSUES', async () => {
    __requestJira.mockResolvedValue(edit(false));
    expect(await canEditIssue('UGVL-1')).toBe(false);
  });

  it('fails closed when the permission call throws (no/invalid user context)', async () => {
    __requestJira.mockRejectedValue(new Error('no user context'));
    expect(await canEditIssue('UGVL-1')).toBe(false);
  });

  it('fails closed on a malformed permission response', async () => {
    __requestJira.mockResolvedValue({ json: async () => ({}) });
    expect(await canEditIssue('UGVL-1')).toBe(false);
  });

  it('fails closed when json() itself rejects', async () => {
    __requestJira.mockResolvedValue({ json: async () => { throw new Error('bad json'); } });
    expect(await canEditIssue('UGVL-1')).toBe(false);
  });
});

// generate (writes the PRD URL field), syncNow (posts a comment + stages), reject
// (discards/suppresses a proposal), approve (applies the staged write). All four mutate
// and must require EDIT_ISSUES; only getState stays open.
const GATED = ['syncNow', 'generate', 'approve', 'reject'];
const payloadFor = (name) => (name === 'generate' ? { url: GOOG } : {});

describe('mutating prd resolvers reject a no-EDIT user and perform NO write (T-026)', () => {
  it.each(GATED)('%s -> no_edit_permission, jira (write path) never called', async (name) => {
    __requestJira.mockResolvedValue(edit(false));
    armJira(); // armed write-spy: must stay untouched
    const res = await prdResolver[name](req(payloadFor(name)));
    expect(res).toEqual({ ok: false, reason: 'no_edit_permission' });
    expect(jira).not.toHaveBeenCalled();
  });

  it.each(GATED)('%s -> fails closed (no write) when the permission check throws', async (name) => {
    __requestJira.mockRejectedValue(new Error('boom'));
    armJira();
    const res = await prdResolver[name](req(payloadFor(name)));
    expect(res).toEqual({ ok: false, reason: 'no_edit_permission' });
    expect(jira).not.toHaveBeenCalled();
  });
});

describe('mutating prd resolvers let an EDIT user through to the write (T-026)', () => {
  beforeEach(() => { __requestJira.mockResolvedValue(edit(true)); });

  it('generate writes the PRD URL custom field on the issue, then stages', async () => {
    armJira({ state: {}, prdUrl: null });
    const res = await prdResolver.generate(req({ url: GOOG }));
    expect(res.ok).toBe(true);
    expect(fieldWrites()).toHaveLength(1);
  });

  it('syncNow proceeds to sync when a PRD URL is known', async () => {
    armJira({ state: {}, prdUrl: GOOG });
    const res = await prdResolver.syncNow(req());
    expect(res.ok).toBe(true);
    expect(jira).toHaveBeenCalled(); // read + stage path executed
  });

  it('reject dismisses a pending proposal (state write occurs)', async () => {
    armJira({ state: { status: 'Pending', pendingHash: 'h1' } });
    const res = await prdResolver.reject(req());
    expect(res).toEqual({ ok: true });
    expect(stateWrites()).toHaveLength(1);
  });

  it('approve still applies the staged write (idiom preserved)', async () => {
    armJira({ state: { status: 'Pending', pendingHash: 'h1', staged: { summaryText: 'S', acItems: ['a'], goalText: 'G' } } });
    const res = await prdResolver.approve(req());
    expect(res).toEqual({ ok: true });
    expect(issueWrites()).toHaveLength(1); // description/AC write via applyStaged
  });
});

describe('read resolver stays open (T-026)', () => {
  it('getState returns state with no EDIT_ISSUES gate consulted', async () => {
    armJira({ state: { status: 'Idle' }, prdUrl: null });
    const res = await prdResolver.getState(req());
    expect(res.key).toBe('UGVL-1');
    expect(__requestJira).not.toHaveBeenCalled(); // read path never invokes the per-issue gate
  });
});
