import { describe, it, expect, beforeEach, vi } from 'vitest';

// --- Mock @forge/api (storage + route) and ./lib (jira/searchJql/logEvent) ---
vi.mock('@forge/api', () => ({
  default: {},
  storage: { get: vi.fn(), set: vi.fn() },
  route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
}));
vi.mock('./lib', () => ({
  jira: vi.fn(),
  searchJql: vi.fn(),
  logEvent: vi.fn(),
}));
// A-02: the Cypress SLA-poll is external egress (OAuth) + live Jira mutations. Mock it so
// we can assert the scheduledSla trigger only invokes it when the flow engine is enabled.
vi.mock('./cypress_poll', () => ({ scheduledCypressPoll: vi.fn() }));

import { storage } from '@forge/api';
import { jira, searchJql, logEvent } from './lib';
import { onIssueChange, runAgingSweep, runSlaNudge, scheduledSla } from './flowservice';
import { scheduledCypressPoll } from './cypress_poll';
import { STALE_LABEL } from './lib/flowsweep';

const NOW = '2026-06-30T00:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const ago = (ms) => new Date(NOW_MS - ms).toISOString();
const DAY = 86400000;
const HOUR = 3600000;

// jira(method, route, body) router driven by a per-test issue fixture.
function mockJira({ issueFields = {}, projectKey = 'UGVL', transitions = [] } = {}) {
  jira.mockImplementation(async (method, r, body) => {
    if (method === 'GET' && /\/transitions$/.test(r)) return { ok: true, status: 200, json: { transitions } };
    if (method === 'GET') return { ok: true, status: 200, json: { key: 'UGVL-1', fields: { project: { key: projectKey }, ...issueFields } } };
    return { ok: true, status: 204, json: {} }; // PUT / POST
  });
}
const putCalls = () => jira.mock.calls.filter((c) => c[0] === 'PUT');
const postCalls = () => jira.mock.calls.filter((c) => c[0] === 'POST');

const FLOW_KEY = 'config:flow';
// The engine ships DISABLED by default (T-022 kill-switch). Behaviour tests must opt the
// engine ON; they do so via this key-aware storage mock that returns an enabled flow
// config and lets every other key fall back to defaults (field map, dedup maps, etc.).
function enableFlow(extra = {}) {
  storage.get.mockImplementation(async (k) => (k === FLOW_KEY ? { enabled: true } : extra[k]));
}
// Backed store that ALSO persists writes, seeded enabled — for multi-run dedup tests.
function enabledBackedStore(seed = {}) {
  const store = { [FLOW_KEY]: { enabled: true }, ...seed };
  storage.get.mockImplementation(async (k) => store[k]);
  storage.set.mockImplementation(async (k, v) => { store[k] = v; });
  return store;
}

beforeEach(() => {
  vi.clearAllMocks();
  // Default: engine ENABLED so the existing behaviour suites exercise real stamping/
  // sweeping. The disabled-by-default fail-safe is asserted in dedicated tests that
  // re-point storage.get at the (disabled) defaults.
  enableFlow();
  storage.set.mockResolvedValue(undefined);
});

describe('onIssueChange — tier stamp trigger', () => {
  it('stamps Standard / No on a low-SP issue with an empty Change Tier', async () => {
    mockJira({ issueFields: { customfield_10023: 2 } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res).toMatchObject({ action: 'set', tier: 'Standard', requiresApproval: 'No' });
    const puts = putCalls();
    expect(puts).toHaveLength(1);
    expect(puts[0][2]).toEqual({ fields: { customfield_10845: { value: 'Standard' }, customfield_10739: { value: 'No' } } });
  });

  it('stamps High / Yes when a security impact is selected (gate stays on)', async () => {
    mockJira({ issueFields: { customfield_10846: [{ value: 'Auth/AuthZ' }], customfield_10023: 1 } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res).toMatchObject({ tier: 'High', requiresApproval: 'Yes' });
    expect(putCalls()[0][2].fields.customfield_10739).toEqual({ value: 'Yes' });
  });

  it('is idempotent — no write when already correctly stamped', async () => {
    mockJira({ issueFields: { customfield_10023: 2, customfield_10845: { value: 'Standard' }, customfield_10739: { value: 'No' } } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res.action).toBe('noop');
    expect(putCalls()).toHaveLength(0);
  });

  it('skips issues outside the main project', async () => {
    mockJira({ projectKey: 'OTHER', issueFields: { customfield_10023: 1 } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res).toMatchObject({ action: 'skipped' });
    expect(putCalls()).toHaveLength(0);
  });

  it('reverts a below-derived downgrade and posts an audit comment', async () => {
    // SP 8 -> derived Normal; current Change Tier Standard (a non-approver downgrade)
    mockJira({ issueFields: { customfield_10023: 8, customfield_10845: { value: 'Standard' }, customfield_10739: { value: 'No' } } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res).toMatchObject({ action: 'revert', tier: 'Normal', requiresApproval: 'Yes' });
    expect(putCalls()[0][2].fields.customfield_10845).toEqual({ value: 'Normal' });
    const comment = postCalls().find((c) => /\/comment$/.test(c[1]));
    expect(comment).toBeTruthy();
    expect(comment[2].body.content[0].content[0].text).toMatch(/reverted to Normal/);
  });

  it('returns skipped when the event carries no issue key', async () => {
    const res = await onIssueChange({});
    expect(res).toMatchObject({ action: 'skipped' });
  });

  it('is a no-op when the master flow flag is disabled — touches no Jira at all (T-022a)', async () => {
    storage.get.mockResolvedValue(undefined); // config:flow -> defaults -> enabled:false
    mockJira({ issueFields: { customfield_10023: 2 } });
    const res = await onIssueChange({ issue: { key: 'UGVL-1' } });
    expect(res).toMatchObject({ action: 'disabled' });
    expect(jira).not.toHaveBeenCalled(); // no read, no stamp
  });
});

describe('runAgingSweep — executor', () => {
  it('nudges idle issues and labels (does NOT auto-close) very-idle ones (T-022b)', async () => {
    searchJql.mockResolvedValue([
      { key: 'UGVL-2', fields: { updated: ago(20 * DAY), labels: [], summary: 'a' } },
      { key: 'UGVL-3', fields: { updated: ago(200 * DAY), labels: [], summary: 'b' } },
    ]);
    mockJira({});
    const res = await runAgingSweep(NOW);
    expect(res).toMatchObject({ nudged: 1, stale: 1 });
    expect(res.closed).toBeUndefined(); // the auto-close path is gone
    // stale issue gets a label-add PUT...
    const labelPut = putCalls().find((c) => c[2] && c[2].update && c[2].update.labels);
    expect(labelPut[2].update.labels).toEqual([{ add: STALE_LABEL }]);
    // ...and NO workflow transition is ever attempted.
    expect(jira.mock.calls.some((c) => /\/transitions$/.test(c[1]))).toBe(false);
    // the stale comment is truthful — no "auto-closed" lie.
    const staleComment = postCalls().find((c) => /UGVL-3\/comment$/.test(c[1]));
    expect(staleComment[2].body.content[0].content[0].text).not.toMatch(/auto-closed/i);
    expect(staleComment[2].body.content[0].content[0].text).toMatch(/stale-review/);
  });

  it('does nothing when the master flow flag is disabled — no JQL, no Jira (T-022a)', async () => {
    storage.get.mockResolvedValue(undefined); // config:flow -> defaults -> enabled:false
    const res = await runAgingSweep(NOW);
    expect(res).toMatchObject({ nudged: 0, stale: 0, disabled: true });
    expect(searchJql).not.toHaveBeenCalled();
    expect(jira).not.toHaveBeenCalled();
  });

  it('still labels and counts a stale issue when the nudge comment fails (T-022d resilience)', async () => {
    searchJql.mockResolvedValue([{ key: 'UGVL-9', fields: { updated: ago(300 * DAY), labels: [] } }]);
    jira.mockImplementation(async (method, r) => {
      if (method === 'POST' && /UGVL-9\/comment$/.test(r)) throw new Error('comment boom');
      return { ok: true, status: 204, json: {} };
    });
    const res = await runAgingSweep(NOW);
    expect(res).toMatchObject({ stale: 1 }); // label landed -> counted despite comment failure
    const labelPut = putCalls().find((c) => c[2] && c[2].update && c[2].update.labels);
    expect(labelPut[2].update.labels).toEqual([{ add: STALE_LABEL }]);
    expect(logEvent).toHaveBeenCalledWith('flowAging', 'stale-comment-failed', 'UGVL-9', expect.any(String));
  });

  it('does NOT count a stale issue (so it retries) when the label PUT returns ok:false (T-022d)', async () => {
    // jira() does NOT throw on an HTTP error — it RETURNS { ok:false } (lib.js). This is the
    // dominant real failure mode (403/404/429/5xx), so the guard must check .ok, not just catch.
    searchJql.mockResolvedValue([{ key: 'UGVL-9', fields: { updated: ago(300 * DAY), labels: [] } }]);
    jira.mockImplementation(async (method, r) => {
      if (method === 'PUT' && /UGVL-9\?/.test(r)) return { ok: false, status: 404, json: {} };
      return { ok: true, status: 204, json: {} };
    });
    const res = await runAgingSweep(NOW);
    expect(res).toMatchObject({ stale: 0 }); // label not applied -> not counted -> retried next run
    // the label never landed, so we must NOT post the (now-false) "labelled stale-review" comment
    expect(postCalls().some((c) => /UGVL-9\/comment$/.test(c[1]))).toBe(false);
    expect(logEvent).toHaveBeenCalledWith('flowAging', 'stale-label-failed', 'UGVL-9', '404');
  });

  it('also skips + retries when the label PUT throws at the network level (T-022d)', async () => {
    searchJql.mockResolvedValue([{ key: 'UGVL-9', fields: { updated: ago(300 * DAY), labels: [] } }]);
    jira.mockImplementation(async (method, r) => {
      if (method === 'PUT' && /UGVL-9\?/.test(r)) throw new Error('network boom');
      return { ok: true, status: 204, json: {} };
    });
    const res = await runAgingSweep(NOW);
    expect(res).toMatchObject({ stale: 0 });
    expect(postCalls().some((c) => /UGVL-9\/comment$/.test(c[1]))).toBe(false);
    expect(logEvent).toHaveBeenCalledWith('flowAging', 'stale-label-failed', 'UGVL-9', expect.any(String));
  });

  it('nudges once per issue across repeated runs, and still stales when idle crosses staleDays (H1)', async () => {
    enabledBackedStore(); // backed store, engine enabled, persists the nudged-dedup map
    mockJira({});

    searchJql.mockResolvedValue([{ key: 'UGVL-2', fields: { updated: ago(20 * DAY), labels: [] } }]);
    expect((await runAgingSweep(NOW)).nudged).toBe(1);
    // second daily run, same idle window: deduped — no re-nudge, no idle-clock reset
    expect((await runAgingSweep(NOW)).nudged).toBe(0);
    // the issue ages past staleDays: labelling is NOT starved — it stales (no close)
    searchJql.mockResolvedValue([{ key: 'UGVL-2', fields: { updated: ago(200 * DAY), labels: [] } }]);
    expect(await runAgingSweep(NOW)).toMatchObject({ nudged: 0, stale: 1 });
  });

  it('continues the aging batch when one issue throws (H3)', async () => {
    searchJql.mockResolvedValue([
      { key: 'UGVL-2', fields: { updated: ago(20 * DAY), labels: [] } },
      { key: 'UGVL-7', fields: { updated: ago(20 * DAY), labels: [] } },
    ]);
    jira.mockImplementation(async (method, r) => {
      if (method === 'POST' && /UGVL-2\/comment$/.test(r)) throw new Error('boom');
      return { ok: true, status: 204, json: {} };
    });
    const res = await runAgingSweep(NOW);
    expect(res.nudged).toBe(1); // UGVL-7 nudged; UGVL-2 threw but did not abort the batch
    expect(logEvent).toHaveBeenCalledWith('flowAging', 'nudge-failed', 'UGVL-2', expect.any(String));
  });
});

describe('runSlaNudge — executor', () => {
  it('notifies fresh waiters and escalates breached ones, recording seen keys', async () => {
    searchJql.mockResolvedValue([
      { key: 'UGVL-4', fields: { statuscategorychangedate: ago(48 * HOUR) } },
      { key: 'UGVL-5', fields: { statuscategorychangedate: ago(1 * HOUR) } },
    ]);
    mockJira({});
    const res = await runSlaNudge(NOW);
    expect(res).toEqual({ notified: 1, escalated: 1 });
    const saved = storage.set.mock.calls.find((c) => c[0] === 'flow:sla:seen');
    expect(saved[1].escalated).toContain('UGVL-4');
    expect(saved[1].notified).toContain('UGVL-5');
  });

  it('does not re-act on already-seen issues', async () => {
    searchJql.mockResolvedValue([{ key: 'UGVL-4', fields: { statuscategorychangedate: ago(48 * HOUR) } }]);
    storage.get.mockImplementation(async (k) => {
      if (k === FLOW_KEY) return { enabled: true };
      if (k === 'flow:sla:seen') return { notified: [], escalated: ['UGVL-4'] };
      return undefined;
    });
    mockJira({});
    const res = await runSlaNudge(NOW);
    expect(res).toEqual({ notified: 0, escalated: 0 });
    expect(postCalls()).toHaveLength(0);
  });

  it('does nothing when the master flow flag is disabled — no JQL, no Jira (T-022a)', async () => {
    storage.get.mockResolvedValue(undefined); // config:flow -> defaults -> enabled:false
    const res = await runSlaNudge(NOW);
    expect(res).toMatchObject({ notified: 0, escalated: 0, disabled: true });
    expect(searchJql).not.toHaveBeenCalled();
    expect(jira).not.toHaveBeenCalled();
  });

  it('escalation names no one when escalateTo is the default unset sentinel (T-022c)', async () => {
    searchJql.mockResolvedValue([{ key: 'UGVL-4', fields: { statuscategorychangedate: ago(48 * HOUR) } }]);
    mockJira({}); // beforeEach enables flow; default escalateTo is null
    await runSlaNudge(NOW);
    const esc = postCalls().find((c) => /UGVL-4\/comment$/.test(c[1]));
    expect(esc[2].body.content[0].content[0].text).toMatch(/SLA breached/);
    expect(esc[2].body.content[0].content[0].text).not.toMatch(/Escalating to/);
  });

  it('escalation names the configured escalateTo target when one is set (T-022c)', async () => {
    storage.get.mockImplementation(async (k) => (k === FLOW_KEY ? { enabled: true, sla: { escalateTo: 'Tech Lead' } } : undefined));
    searchJql.mockResolvedValue([{ key: 'UGVL-4', fields: { statuscategorychangedate: ago(48 * HOUR) } }]);
    mockJira({});
    await runSlaNudge(NOW);
    const esc = postCalls().find((c) => /UGVL-4\/comment$/.test(c[1]));
    expect(esc[2].body.content[0].content[0].text).toMatch(/Escalating to Tech Lead/);
  });

  it('continues the SLA batch when one issue throws, recording only the successes (H3)', async () => {
    searchJql.mockResolvedValue([
      { key: 'UGVL-4', fields: { statuscategorychangedate: ago(48 * HOUR) } },
      { key: 'UGVL-8', fields: { statuscategorychangedate: ago(48 * HOUR) } },
    ]);
    jira.mockImplementation(async (method, r) => {
      if (method === 'POST' && /UGVL-4\/comment$/.test(r)) throw new Error('boom');
      return { ok: true, status: 204, json: {} };
    });
    const res = await runSlaNudge(NOW);
    expect(res.escalated).toBe(1); // UGVL-8 escalated; UGVL-4 threw but did not abort
    const saved = storage.set.mock.calls.find((c) => c[0] === 'flow:sla:seen');
    expect(saved[1].escalated).toEqual(['UGVL-8']); // only the success is recorded as seen
    expect(logEvent).toHaveBeenCalledWith('flowSla', 'escalate-failed', 'UGVL-4', expect.any(String));
  });
});

describe('scheduledSla — Cypress-poll kill-switch gate (A-02)', () => {
  it('does NOT run the Cypress poll when the flow engine is disabled — and runSlaNudge no-ops', async () => {
    storage.get.mockResolvedValue(undefined); // config:flow -> defaults -> enabled:false
    const res = await scheduledSla();
    // The hourly trigger must respect the master kill-switch: no external egress, no Jira.
    expect(scheduledCypressPoll).not.toHaveBeenCalled();
    // ...and the SLA nudge itself is still invoked, returning its disabled no-op.
    expect(res).toMatchObject({ notified: 0, escalated: 0, disabled: true });
  });

  it('DOES run the Cypress poll when the flow engine is enabled', async () => {
    enableFlow(); // config:flow -> { enabled: true }
    searchJql.mockResolvedValue([]); // runSlaNudge finds no waiters
    await scheduledSla();
    expect(scheduledCypressPoll).toHaveBeenCalledTimes(1);
  });
});
