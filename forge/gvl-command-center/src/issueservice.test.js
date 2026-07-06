// Tests for issueservice.js — column allowlist + response mapper (T-043 F-4).
// Verifies that duedate and resolution are admitted by the ALLOWED set and surfaced
// in the returned issue objects. A bogus field must still be dropped.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Hoisted spies (A-01) — created before vi.mock so the factory can reference them.
// `mockRequestJira` captures the request body (body/mapper assertions read it); both identity
// spies route through it so those existing assertions are identity-agnostic. The two identity
// spies (`mockAsUser`/`mockAsApp`) let us assert getIssues runs as the INVOKING USER (asUser),
// never as the app (asApp) — the A-01 permission-boundary fix.
const mockRequestJira = vi.hoisted(() => vi.fn());
const mockAsUser = vi.hoisted(() => vi.fn(() => ({ requestJira: mockRequestJira })));
const mockAsApp = vi.hoisted(() => vi.fn(() => ({ requestJira: mockRequestJira })));
vi.mock('@forge/api', () => ({
  default: {
    asApp: mockAsApp,
    asUser: mockAsUser,
  },
  // route is a tagged template literal — mock as a simple passthrough string joiner.
  route: (strings, ...values) =>
    strings.reduce((acc, str, i) => acc + str + (values[i] ?? ''), ''),
}));

import { getIssues } from './issueservice';

// Helper: build a fake 200 response with the given issues array.
function makeOkRes(issues = []) {
  return {
    ok: true,
    json: () => Promise.resolve({ issues, total: issues.length }),
  };
}

// Helper: extract the parsed request body from the first requestJira call.
function captureBody() {
  return JSON.parse(mockRequestJira.mock.calls[0][1].body);
}

beforeEach(() => {
  mockRequestJira.mockReset();
  // mockClear (NOT mockReset) — the identity spies carry an implementation that returns
  // { requestJira }; mockReset would wipe it, so api.asUser() would return undefined and
  // .requestJira would throw a TypeError that masquerades as a fail-closed pass.
  mockAsUser.mockClear();
  mockAsApp.mockClear();
});

describe('getIssues — allowlist (F-4 additive)', () => {
  it('includes duedate in the requestJira field list when requested', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: ['duedate'] });
    expect(captureBody().fields).toContain('duedate');
  });

  it('includes resolution in the requestJira field list when requested', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: ['resolution'] });
    expect(captureBody().fields).toContain('resolution');
  });

  it('drops a bogus field not in the allowlist', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: ['bogus-field'] });
    expect(captureBody().fields).not.toContain('bogus-field');
  });

  it('still includes known fields alongside the new ones', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: ['status', 'duedate', 'resolution'] });
    const f = captureBody().fields;
    expect(f).toContain('status');
    expect(f).toContain('duedate');
    expect(f).toContain('resolution');
  });
});

describe('getIssues — response mapper (F-4 additive)', () => {
  it('surfaces duedate from the Jira response', async () => {
    const issue = {
      key: 'UGVL-101',
      fields: {
        summary: 'A change request',
        status: null, assignee: null, priority: null, issuetype: null,
        duedate: '2026-08-15',
        resolution: null,
      },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    // T-045: CCB migrated into UGVL as "Change Request"/"Post-Mortem" issue types — the
    // sample jql/key below reflect the migrated location, not the archived CCB project.
    const r = await getIssues({ jql: 'project=UGVL AND issuetype="Change Request"', fields: ['duedate'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].duedate).toBe('2026-08-15');
  });

  it('surfaces resolution.name from the Jira response', async () => {
    const issue = {
      key: 'UGVL-102',
      fields: {
        summary: 'A resolved change',
        status: null, assignee: null, priority: null, issuetype: null,
        duedate: null,
        resolution: { name: 'Approved' },
      },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL AND issuetype="Change Request"', fields: ['resolution'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].resolution).toBe('Approved');
  });

  it('returns null duedate when the field is absent', async () => {
    const issue = {
      key: 'UGVL-103',
      fields: { summary: 'No due date', status: null, assignee: null, priority: null, issuetype: null },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL AND issuetype="Change Request"', fields: [] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].duedate).toBeNull();
  });

  it('returns null resolution when the field is absent', async () => {
    const issue = {
      key: 'UGVL-104',
      fields: { summary: 'No resolution', status: null, assignee: null, priority: null, issuetype: null },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL AND issuetype="Change Request"', fields: [] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].resolution).toBeNull();
  });
});

// ── T-044: RICE custom fields (additive) ─────────────────────────────────────

describe('getIssues — RICE field allowlist (T-044 additive)', () => {
  const riceFields = [
    'customfield_11017', // Reach
    'customfield_11018', // Impact
    'customfield_11019', // Confidence
    'customfield_11020', // Effort
    'customfield_11021', // RICE Score (computed)
  ];

  for (const cf of riceFields) {
    it(`passes ${cf} through the allowlist to requestJira`, async () => {
      mockRequestJira.mockResolvedValue(makeOkRes());
      await getIssues({ jql: 'project=UGVL', fields: [cf] });
      expect(captureBody().fields).toContain(cf);
    });
  }

  it('a bogus customfield still drops (existing guard)', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: ['customfield_99999'] });
    expect(captureBody().fields).not.toContain('customfield_99999');
  });
});

describe('getIssues — RICE response mapper (T-044 additive)', () => {
  it('surfaces customfield_11021 (RICE Score) from the Jira response', async () => {
    const issue = {
      key: 'UGVL-10',
      fields: {
        summary: 'Project Alpha',
        status: null, assignee: null, priority: null, issuetype: null,
        customfield_11021: 1500,
      },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL', fields: ['customfield_11021'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].customfield_11021).toBe(1500);
  });

  it('returns null (not 0) when RICE Score field is absent (honest empty)', async () => {
    const issue = {
      key: 'UGVL-11',
      fields: { summary: 'Project Beta', status: null, assignee: null, priority: null, issuetype: null },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL', fields: ['customfield_11021'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].customfield_11021).toBeNull();
  });

  it('returns 0 (not null) when RICE Score is exactly zero — avoids ?? null trap', async () => {
    // Critical: a legitimate score of 0 must not be coerced to null.
    const issue = {
      key: 'UGVL-12',
      fields: {
        summary: 'Project Zero',
        status: null, assignee: null, priority: null, issuetype: null,
        customfield_11021: 0,
      },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL', fields: ['customfield_11021'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].customfield_11021).toBe(0);
  });

  it('surfaces customfield_11017 (Reach) from the Jira response', async () => {
    const issue = {
      key: 'UGVL-13',
      fields: {
        summary: 'Project Gamma',
        status: null, assignee: null, priority: null, issuetype: null,
        customfield_11017: 5000,
      },
    };
    mockRequestJira.mockResolvedValue(makeOkRes([issue]));
    const r = await getIssues({ jql: 'project=UGVL', fields: ['customfield_11017'] });
    expect(r.ok).toBe(true);
    expect(r.issues[0].customfield_11017).toBe(5000);
  });
});

// ── A-01: viewer-scoped reads — run as the INVOKING USER, fail closed ─────────
// The issue-list gadget's JQL is arbitrary free-form text the user types into the Edit
// panel. Executing it as the APP (asApp) let any licensed viewer read issues in restricted
// projects / issue-security levels the app can see but they personally cannot — a permission-
// boundary bypass. getIssues must run as the invoking user (asUser) so results are scoped to
// the viewer's own Jira permissions, and must fail closed (never fall back to asApp).
describe('getIssues — A-01 viewer-scoping (asUser, fail-closed)', () => {
  it('queries as the invoking user (api.asUser), never as the app (api.asApp)', async () => {
    mockRequestJira.mockResolvedValue(makeOkRes());
    await getIssues({ jql: 'project=UGVL', fields: [] });
    expect(mockAsUser).toHaveBeenCalled();
    expect(mockAsApp).not.toHaveBeenCalled();
  });

  it('fails closed on a non-2xx asUser response (403 restricted project): {ok:false}, no issues leaked, no asApp fallback', async () => {
    mockRequestJira.mockResolvedValue({
      ok: false,
      status: 403,
      json: () => Promise.resolve({ errorMessages: ['You do not have permission to view these issues'] }),
    });
    const r = await getIssues({ jql: 'project=RESTRICTED', fields: [] });
    expect(r.ok).toBe(false);
    expect(r.issues).toBeUndefined();
    expect(mockAsApp).not.toHaveBeenCalled();
  });

  it('fails closed when asUser throws (no invoking-user context): {ok:false}, no issues leaked, no asApp fallback', async () => {
    mockRequestJira.mockRejectedValue(new Error('No user context available'));
    const r = await getIssues({ jql: 'project=UGVL', fields: [] });
    expect(r.ok).toBe(false);
    expect(r.issues).toBeUndefined();
    expect(mockAsApp).not.toHaveBeenCalled();
  });
});
