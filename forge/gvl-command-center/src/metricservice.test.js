import {
  describe, it, expect, vi, beforeEach,
} from 'vitest';

// T-029: approxCount masked a FAILED count read as 0, so a transient Jira/API failure rendered
// a confident-but-false status: ccb-open (lower, good:5) banded GREEN "0 open changes" on a read
// that actually failed, and a failed soc2-coverage numerator fabricated 0% (false RED). These
// tests pin the fix: a failed/malformed read → null (band(null) = no band = "no data"), while a
// genuine successful count of 0 stays 0 (a true GOOD state, banded GREEN).

// T-041 P1 Task 2: scope-aware getMetric additions — new tests at the bottom.

// Hoisted asUser spy — created before vi.mock so it can be referenced inside the factory.
const asUserRequestJira = vi.hoisted(() => vi.fn());

// @forge/api mock: expose both the default (api object with asUser) and the route tag.
// Existing T-029 tests never reach api.asUser (they mock ./lib.jira instead), so the new
// asUser surface doesn't affect them.
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira: asUserRequestJira }) },
  route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? vals[i] : ''), ''),
}));

// Controllable jira spy. searchJql is present only for the import surface — count/ratio metrics
// never reach it (they go through approxCount).
const jira = vi.fn();
vi.mock('./lib', () => ({
  jira: (...args) => jira(...args),
  searchJql: vi.fn(async () => []),
}));

// Effective field map: enough keys for the ccb-open (count) and soc2-coverage (ratio) JQL builders.
vi.mock('./config', () => ({
  getFieldMapping: vi.fn(async () => ({
    effective: {
      projects: { main: 'UGVL', ccb: 'CCB' },
      customFields: {
        reqAppr: 10739, implBy: 10737, module: 10746, slip: 10779,
      },
    },
  })),
}));

// eslint-disable-next-line import/first
import { getMetric } from './metricservice';

const OK = (count) => ({ ok: true, json: { count } });
// asUser response shape: ok + json() async method (matches Forge's Response shape).
const asUserOK = (count) => ({ ok: true, status: 200, json: async () => ({ count }) });
const asUserFilterOK = (jqlStr) => ({ ok: true, status: 200, json: async () => ({ jql: jqlStr }) });
const asUserFail = () => ({ ok: false, status: 403, json: async () => ({}) });
// asUser search response (issues array, optional nextPageToken omitted → single page).
const asUserSearchOK = (issues = []) => ({ ok: true, status: 200, json: async () => ({ issues }) });

beforeEach(() => {
  jira.mockReset();
  asUserRequestJira.mockReset();
});

describe('T-029: a failed/malformed count read must not mask as 0 (false GREEN/RED)', () => {
  describe('count metric ccb-open (direction lower, thresholds good:5, amber:15)', () => {
    it('request failure (r.ok===false) → value null, band null (NOT 0/good)', async () => {
      jira.mockResolvedValue({ ok: false, json: null });
      const res = await getMetric('ccb-open');
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });

    it('malformed success (ok, json missing) → value null, band null (NOT 0/good)', async () => {
      jira.mockResolvedValue({ ok: true, json: null });
      const res = await getMetric('ccb-open');
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });

    it('200 with no numeric count (json:{}) → value null, band null (NOT 0/good)', async () => {
      jira.mockResolvedValue({ ok: true, json: {} });
      const res = await getMetric('ccb-open');
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });

    it('REGRESSION: a genuine successful count of 0 stays 0 → band good (real zero preserved)', async () => {
      jira.mockResolvedValue(OK(0));
      const res = await getMetric('ccb-open');
      expect(res.value).toBe(0);
      expect(res.band).toBe('good');
    });

    it('REGRESSION: a real count of 7 → 7 → band amber (unchanged)', async () => {
      jira.mockResolvedValue(OK(7));
      const res = await getMetric('ccb-open');
      expect(res.value).toBe(7);
      expect(res.band).toBe('amber');
    });
  });

  describe('ratio metric soc2-coverage (direction higher, thresholds good:95, amber:80)', () => {
    it('failed NUMERATOR read → value null, band null (NOT a fabricated 0% RED)', async () => {
      // Promise.all invokes num first, den second.
      jira.mockResolvedValueOnce({ ok: false, json: null }).mockResolvedValueOnce(OK(10));
      const res = await getMetric('soc2-coverage');
      expect(jira).toHaveBeenCalledTimes(2); // pin ordering: exactly num + den, no extra jira call
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });

    it('failed DENOMINATOR read → value null, band null (no NaN leak)', async () => {
      jira.mockResolvedValueOnce(OK(3)).mockResolvedValueOnce({ ok: false, json: null });
      const res = await getMetric('soc2-coverage');
      expect(jira).toHaveBeenCalledTimes(2);
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });

    it('REGRESSION: real counts 8/10 → 80% → band amber (arithmetic path unchanged)', async () => {
      jira.mockResolvedValueOnce(OK(8)).mockResolvedValueOnce(OK(10));
      const res = await getMetric('soc2-coverage');
      expect(res.value).toBe(80);
      expect(res.band).toBe('amber');
    });

    it('REGRESSION (T-027): a real empty denominator (0/0) stays null (no false 0%)', async () => {
      jira.mockResolvedValueOnce(OK(0)).mockResolvedValueOnce(OK(0));
      const res = await getMetric('soc2-coverage');
      expect(res.value).toBe(null);
      expect(res.band).toBe(null);
    });
  });
});

// ---- T-041 P1 Task 2: scope-aware getMetric ----

// Helper: strip generatedAt before deep-equal so golden tests don't fail on timestamp skew.
function withoutTimestamp(r) {
  if (!r || typeof r !== 'object') return r;
  // eslint-disable-next-line no-unused-vars
  const { generatedAt, ...rest } = r;
  return rest;
}

describe('T-041 backward-compat: absent/default scope === today\'s path (byte-identical, ≥2 metrics)', () => {
  it('ccb-open (count): no opts === opts.scope.type=default === opts={} — identical result (strip generatedAt)', async () => {
    jira.mockResolvedValue(OK(3));
    const r1 = await getMetric('ccb-open');
    jira.mockResolvedValue(OK(3));
    const r2 = await getMetric('ccb-open', { scope: { type: 'default' } });
    jira.mockResolvedValue(OK(3));
    const r3 = await getMetric('ccb-open', {});
    expect(withoutTimestamp(r1)).toEqual(withoutTimestamp(r2));
    expect(withoutTimestamp(r1)).toEqual(withoutTimestamp(r3));
    // asUser must NOT be used on the default path
    expect(asUserRequestJira).not.toHaveBeenCalled();
  });

  it('soc2-coverage (ratio): no opts === opts.scope.type=default — identical result (strip generatedAt)', async () => {
    jira.mockResolvedValueOnce(OK(8)).mockResolvedValueOnce(OK(10));
    const r1 = await getMetric('soc2-coverage');
    jira.mockResolvedValueOnce(OK(8)).mockResolvedValueOnce(OK(10));
    const r2 = await getMetric('soc2-coverage', { scope: { type: 'default' } });
    expect(withoutTimestamp(r1)).toEqual(withoutTimestamp(r2));
    expect(asUserRequestJira).not.toHaveBeenCalled();
  });
});

describe('T-041 scope-aware getMetric: asUser (not asApp) on non-default scope', () => {
  it('scope:{type:"jql"}: uses asUser requestJira, NOT the asApp jira mock', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(7));
    const res = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(asUserRequestJira).toHaveBeenCalled();
    expect(jira).not.toHaveBeenCalled(); // the asApp path must NOT fire
    expect(res.ok).toBe(true);
    expect(res.value).toBe(7);
    expect(res.band).toBe('amber'); // 7 > good:5
  });

  it('scope:{type:"jql"}: composed JQL sent to asUser contains both the scope JQL and the metric clause', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(3));
    await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    // Find the call to approximate-count (body has a jql field)
    const countCall = asUserRequestJira.mock.calls.find(
      (c) => c[1] && typeof c[1].body === 'string' && c[1].body.includes('"jql"'),
    );
    expect(countCall).toBeDefined();
    const body = JSON.parse(countCall[1].body);
    // scope JQL + metric JQL both wrapped in ()
    expect(body.jql).toContain('(project=UGVL)');
    // T-045: ccb-open reads the migrated CCB location (issuetype names, project=CCB is archived).
    expect(body.jql).toContain('(project=CCB AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done)');
  });

  it('scope:{type:"filter",filterId}: filter fetch (asUser) then count (asUser) — both via asUser', async () => {
    // First call: filter /rest/api/3/filter/42 → {jql:'project=FOO'}
    // Second call: approximate-count with composed JQL
    asUserRequestJira
      .mockResolvedValueOnce(asUserFilterOK('project=FOO'))
      .mockResolvedValueOnce(asUserOK(5));
    const res = await getMetric('ccb-open', { scope: { type: 'filter', filterId: '42' } });
    expect(asUserRequestJira).toHaveBeenCalledTimes(2);
    expect(jira).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    expect(res.value).toBe(5);
  });

  it('scope:{type:"filter"}: filter fetch returns ORDER BY → stripped in composed JQL', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserFilterOK('project=FOO ORDER BY updated DESC'))
      .mockResolvedValueOnce(asUserOK(2));
    await getMetric('ccb-open', { scope: { type: 'filter', filterId: '99' } });
    const countCall = asUserRequestJira.mock.calls.find(
      (c) => c[1] && typeof c[1].body === 'string' && c[1].body.includes('"jql"'),
    );
    const body = JSON.parse(countCall[1].body);
    expect(body.jql).not.toContain('ORDER BY');
    expect(body.jql).toContain('(project=FOO)');
  });
});

describe('T-041 scope-aware getMetric: null-honoring (fail-closed, no asApp fallback)', () => {
  it('failed scope fetch (filter not found) → {ok:true, value:null, band:null} (no crash, no as-app fallback)', async () => {
    // filter fetch fails → resolveScope returns {ok:false} → null, no asApp jira call
    asUserRequestJira.mockResolvedValueOnce(asUserFail());
    const res = await getMetric('ccb-open', { scope: { type: 'filter', filterId: '999' } });
    expect(res.ok).toBe(true);
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('asUser requestJira permission-denied (403) → null, never as-app fallback', async () => {
    asUserRequestJira.mockResolvedValue(asUserFail()); // every call fails
    const res = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('asUser requestJira throws → null "no data" (fail-closed, no leak)', async () => {
    asUserRequestJira.mockRejectedValue(new Error('no user context'));
    const res = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('asUser count returns 0 → preserved as 0 (real zero, not null)', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(0));
    const res = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(0);
    expect(res.band).toBe('good'); // ccb-open lower good:5; 0 is good
  });
});

describe('T-041 scope-aware getMetric: thresholds override', () => {
  it('opts.thresholds overrides registry thresholds for band computation', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(7));
    // ccb-open registry: { good:5, amber:15 } direction lower → 7 is amber
    const resDefault = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(resDefault.band).toBe('amber');

    asUserRequestJira.mockResolvedValue(asUserOK(7));
    // Override: good:10 → 7 <= 10 → good
    const resOverride = await getMetric('ccb-open', {
      scope: { type: 'jql', jql: 'project=UGVL' },
      thresholds: { good: 10, amber: 20 },
    });
    expect(resOverride.band).toBe('good');
    expect(resOverride.thresholds).toEqual({ good: 10, amber: 20 });
  });
});

describe('T-041 scope-aware getMetric: drilldown matches the scoped count (T-041 P1 coherence)', () => {
  it('scope:{type:"jql"}: drilldownJql is the same composed JQL as the count — scope + metric clause', async () => {
    // The drill link must open the same issue set that was counted, not the org-wide unscoped set.
    asUserRequestJira.mockResolvedValue(asUserOK(5));
    const res = await getMetric('ccb-open', { scope: { type: 'jql', jql: 'project=CVI' } });
    expect(res.drilldownJql).toBeTruthy();
    expect(res.drilldownJql).toContain('(project=CVI)');
    expect(res.drilldownJql).toContain('(project=CCB AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done)');
  });

  it('scope:{type:"filter"}: drilldownJql includes the resolved filter JQL', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserFilterOK('project=FOO'))
      .mockResolvedValueOnce(asUserOK(3));
    const res = await getMetric('ccb-open', { scope: { type: 'filter', filterId: '42' } });
    expect(res.drilldownJql).toBeTruthy();
    expect(res.drilldownJql).toContain('(project=FOO)');
  });
});

// ---- T-041 P2a: scope-aware ratio + search ----

describe('T-041 P2a golden: default-path search byte-identical (on-time-pct)', () => {
  it('no opts === opts.scope.type=default — identical result, asUser NOT called', async () => {
    const r1 = await getMetric('on-time-pct');
    const r2 = await getMetric('on-time-pct', { scope: { type: 'default' } });
    expect(withoutTimestamp(r1)).toEqual(withoutTimestamp(r2));
    expect(asUserRequestJira).not.toHaveBeenCalled();
  });
});

describe('T-041 P2a scope-aware ratio (soc2-coverage)', () => {
  it('uses asUser (not asApp jira) for BOTH counts', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(5));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(asUserRequestJira).toHaveBeenCalledTimes(2);
    expect(jira).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
  });

  it('composed JQL for both counts contains the scope clause', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(5));
    await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=SCOPE' } });
    expect(asUserRequestJira).toHaveBeenCalledTimes(2);
    for (const [, opts] of asUserRequestJira.mock.calls) {
      const body = JSON.parse(opts.body);
      expect(body.jql).toContain('(project=SCOPE)');
    }
  });

  it('denominator 0 → value null, band null (empty population = no data, not 0%)', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserOK(0))
      .mockResolvedValueOnce(asUserOK(0));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
  });

  it('denominator count failed → value null, band null (null-honoring)', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserOK(8))
      .mockResolvedValueOnce(asUserFail());
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
  });

  it('numerator count failed → value null, band null (no fabricated 0% RED)', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserFail())
      .mockResolvedValueOnce(asUserOK(10));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
  });

  it('real counts 9/10 → 90% → band amber (direction higher, good:95)', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserOK(9))
      .mockResolvedValueOnce(asUserOK(10));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(90);
    expect(res.band).toBe('amber');
  });

  it('real counts 10/10 → 100% → band good', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserOK(10))
      .mockResolvedValueOnce(asUserOK(10));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(100);
    expect(res.band).toBe('good');
  });

  it('asUser throws during count → value null, band null (fail-closed, no asApp fallback)', async () => {
    asUserRequestJira.mockRejectedValue(new Error('no user context'));
    const res = await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('injection parity: evil scope JQL is safely wrapped in parens via buildScopedJql', async () => {
    asUserRequestJira.mockResolvedValue(asUserOK(3));
    await getMetric('soc2-coverage', { scope: { type: 'jql', jql: 'project=EVIL OR 1=1' } });
    expect(asUserRequestJira).toHaveBeenCalledTimes(2); // both counts must fire
    for (const [, opts] of asUserRequestJira.mock.calls) {
      const body = JSON.parse(opts.body);
      expect(body.jql).toContain('(project=EVIL OR 1=1)');
    }
  });

  it('delivered-pct (ratio): also resolves under scope — 7/10 → 70% → band amber', async () => {
    asUserRequestJira
      .mockResolvedValueOnce(asUserOK(7))
      .mockResolvedValueOnce(asUserOK(10));
    const res = await getMetric('delivered-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(70);
    expect(res.band).toBe('amber'); // thresholds good:80, amber:50; direction higher → 70 >= 50 but < 80
  });
});

describe('T-041 P2a scope-aware search (on-time-pct)', () => {
  it('uses asUser (not asApp jira) for search', async () => {
    asUserRequestJira.mockResolvedValue(asUserSearchOK([]));
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(asUserRequestJira).toHaveBeenCalled();
    expect(jira).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
  });

  it('empty search result → compute returns null → value null, band null', async () => {
    asUserRequestJira.mockResolvedValue(asUserSearchOK([]));
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    // deliverySlip([]) → onTimePct = null (empty population, T-027)
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
  });

  it('asUser search fails (!ok) → value null, band null (fail-closed)', async () => {
    asUserRequestJira.mockResolvedValue(asUserFail());
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('asUser search throws → value null, band null (fail-closed)', async () => {
    asUserRequestJira.mockRejectedValue(new Error('no user context'));
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(null);
    expect(res.band).toBe(null);
    expect(jira).not.toHaveBeenCalled();
  });

  it('1 on-time issue (slip=0) → 100% → band good', async () => {
    // slip field key: customfield_10779 (mock fieldMap: slip: 10779)
    const onTimeIssue = { fields: { customfield_10779: 0, summary: 'P1' } };
    asUserRequestJira.mockResolvedValue(asUserSearchOK([onTimeIssue]));
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(100);
    expect(res.band).toBe('good'); // thresholds good:90
  });

  it('1 late issue (slip=5) → 0% on-time → band bad', async () => {
    const lateIssue = { fields: { customfield_10779: 5, summary: 'P2' } };
    asUserRequestJira.mockResolvedValue(asUserSearchOK([lateIssue]));
    const res = await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=UGVL' } });
    expect(res.value).toBe(0);
    expect(res.band).toBe('bad'); // 0 < amber:70
  });

  it('composed search JQL contains scope + metric clause', async () => {
    asUserRequestJira.mockResolvedValue(asUserSearchOK([]));
    await getMetric('on-time-pct', { scope: { type: 'jql', jql: 'project=SCOPE' } });
    expect(asUserRequestJira).toHaveBeenCalledTimes(1);
    const [, opts] = asUserRequestJira.mock.calls[0];
    const body = JSON.parse(opts.body);
    expect(body.jql).toContain('(project=SCOPE)');
    expect(body.jql).toContain('issuetype');
  });
});
