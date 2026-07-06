import { describe, it, expect } from 'vitest';
import { buildQueries } from './queries';
import { DEFAULT_FIELD_MAP, mergeFieldMap } from './fieldmap';

describe('buildQueries — default-map parity (byte-for-byte vs today index.js literals)', () => {
  const Q = buildQueries(DEFAULT_FIELD_MAP);

  it('overview count strings', () => {
    expect(Q.overview.soc2Den).toBe('project=UGVL AND statusCategory=Done AND cf[10739]="Yes"');
    expect(Q.overview.soc2Num).toBe('project=UGVL AND statusCategory=Done AND cf[10739]="Yes" AND cf[10737] is not EMPTY');
    expect(Q.overview.done).toBe('project=UGVL AND statusCategory=Done AND issuetype in standardIssueTypes()');
    expect(Q.overview.total).toBe('project=UGVL AND issuetype in standardIssueTypes()');
    expect(Q.overview.resolved180).toBe('project=UGVL AND resolutiondate >= -180d AND issuetype in standardIssueTypes()');
    // T-045: CCB project migrated/archived into UGVL as Change Request + Post-Mortem issue
    // types (same statuses, same global workflow) — query the new home, not the dead project.
    expect(Q.overview.ccbOpen).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done');
  });

  it('overview.lead search descriptor', () => {
    expect(Q.overview.lead).toEqual({
      jql: 'project=UGVL AND resolutiondate is not EMPTY',
      fields: ['created', 'resolutiondate'],
      cap: 1200,
    });
  });

  it('hours search descriptors', () => {
    expect(Q.hours.tech).toEqual({ jql: 'project=UGVL AND issuetype=10046 AND timespent>0', fields: ['assignee', 'timespent'], cap: 1500 });
    expect(Q.hours.qa).toEqual({ jql: 'project=UGVL AND issuetype=10202 AND timespent>0', fields: ['assignee', 'timespent'], cap: 1500 });
  });

  it('delivery search descriptor', () => {
    expect(Q.delivery).toEqual({
      jql: 'project=UGVL AND issuetype in (Project,Epic) AND cf[10779] is not EMPTY',
      fields: ['customfield_10779', 'customfield_10746', 'summary', 'status'],
      cap: 200,
    });
  });

  it('throughput parameterised builders + sp descriptor', () => {
    expect(Q.throughput.created(2024)).toBe('project=UGVL AND issuetype in standardIssueTypes() AND created >= "2024-01-01" AND created <= "2024-12-31"');
    expect(Q.throughput.resolved(2019)).toBe('project=UGVL AND issuetype in standardIssueTypes() AND resolutiondate >= "2019-01-01" AND resolutiondate <= "2019-12-31"');
    expect(Q.throughput.sp).toEqual({
      jql: 'project=UGVL AND cf[10023] is not EMPTY',
      fields: ['customfield_10023', 'customfield_10746', 'statusCategory'],
      cap: 1000,
    });
  });

  it('quality strings + builders + gaps descriptor', () => {
    expect(Q.quality.bugs('CVI')).toBe('project=UGVL AND issuetype=Bug AND cf[10746]="CVI"');
    expect(Q.quality.total('VFD')).toBe('project=UGVL AND issuetype in (Story,Bug,"Tech Debt") AND cf[10746]="VFD"');
    expect(Q.quality.yes).toBe('project=UGVL AND cf[10739]="Yes"');
    expect(Q.quality.no).toBe('project=UGVL AND cf[10739]="No"');
    expect(Q.quality.humanValidated).toBe('project=UGVL AND cf[10738] is not EMPTY');
    expect(Q.quality.gaps).toEqual({
      jql: 'project=UGVL AND statusCategory=Done AND cf[10739]="Yes" AND cf[10737] is EMPTY',
      fields: ['summary', 'customfield_10746'],
      cap: 50,
    });
  });

  it('flow count strings', () => {
    expect(Q.flow.todo).toBe('project=UGVL AND statusCategory="To Do" AND issuetype in standardIssueTypes()');
    expect(Q.flow.prog).toBe('project=UGVL AND statusCategory="In Progress" AND issuetype in standardIssueTypes()');
    expect(Q.flow.done).toBe('project=UGVL AND statusCategory=Done AND issuetype in standardIssueTypes()');
  });

  // T-045: CCB (project id 10333, 46 issues) migrated into UGVL as two new issue types
  // ("Change Request": 36 former Tasks, "Post-Mortem": 10 Post-Mortems) then archived —
  // project=CCB now returns ZERO issues (false-zero risk). Every ccb.* query is rewired to
  // the migrated location: project=UGVL AND issuetype in (...), narrowed per query intent.
  // Types are named literals (never ids) — sandbox/prod issuetype ids differ.
  it('ccb count strings incl. the literal apostrophe in "Won\'t Do" — rewired to the migrated UGVL location', () => {
    // total/done/pending: the whole migrated CCB population (both types), same semantics as before.
    expect(Q.ccb.total).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem")');
    expect(Q.ccb.done).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem") AND statusCategory=Done');
    expect(Q.ccb.pending).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done');
    // postmortems: already type-scoped to Post-Mortem only — just needs the new project.
    expect(Q.ccb.postmortems).toBe('project=UGVL AND issuetype="Post-Mortem"');
    // trdMissing: TRD (Technical Requirements Doc) is a Change-Request-only concept (matches
    // roledashboards' "Approved Releases Missing TRD" tile, which is CR-scoped) — narrowed from
    // "all CCB Done" to "Change Request Done" (behavior change: Done Post-Mortems, which never
    // carried a TRD, no longer inflate this count).
    expect(Q.ccb.trdMissing).toBe('project=UGVL AND issuetype="Change Request" AND statusCategory=Done AND cf[10699] is EMPTY');
    // fail: a resolution-outcome read that can apply to either type — keeps the combined population.
    expect(Q.ccb.fail).toBe('project=UGVL AND issuetype in ("Change Request","Post-Mortem") AND statusCategory=Done AND resolution in ("Won\'t Do","Declined","Cannot Reproduce")');
  });

  // G1 F1 fix: trdCoveragePct (format.js) must denominate on the SAME population trdMissing
  // was computed against (Change-Request-only Done), not the both-type success+fail total —
  // otherwise Done Post-Mortems (excluded from trdMissing) pad the denominator while silently
  // counting as TRD-compliant, inflating the coverage percentage.
  it('ccb.crDone is a Change-Request-only Done count — the same population as trdMissing', () => {
    expect(Q.ccb.crDone).toBe('project=UGVL AND issuetype="Change Request" AND statusCategory=Done');
  });

  it('read-back keys + modules', () => {
    expect(Q.keys).toEqual({ module: 'customfield_10746', slip: 'customfield_10779', sp: 'customfield_10023' });
    expect(Q.modules).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });
});

describe('buildQueries — prod portability (overridden map flows new ids/keys)', () => {
  const prod = mergeFieldMap({
    customFields: { reqAppr: 99001, slip: 99002, module: 99003 },
    projects: { main: 'PROD', ccb: 'CHG' },
    modules: ['X', 'Y'],
  });
  const Q = buildQueries(prod);

  it('new custom-field ids appear in JQL', () => {
    expect(Q.overview.soc2Den).toBe('project=PROD AND statusCategory=Done AND cf[99001]="Yes"');
    expect(Q.delivery.jql).toBe('project=PROD AND issuetype in (Project,Epic) AND cf[99002] is not EMPTY');
  });

  it('new project keys + modules + read-back keys flow through; un-overridden ids keep defaults', () => {
    expect(Q.overview.total).toBe('project=PROD AND issuetype in standardIssueTypes()');
    // The issuetype-name narrowing is unconditional (it encodes the migration outcome, not an
    // env-specific choice) — an overridden ccb project key still gets the same clause appended.
    expect(Q.overview.ccbOpen).toBe('project=CHG AND issuetype in ("Change Request","Post-Mortem") AND statusCategory != Done');
    expect(Q.ccb.total).toBe('project=CHG AND issuetype in ("Change Request","Post-Mortem")');
    expect(Q.delivery.fields).toEqual(['customfield_99002', 'customfield_99003', 'summary', 'status']);
    expect(Q.keys).toEqual({ module: 'customfield_99003', slip: 'customfield_99002', sp: 'customfield_10023' });
    expect(Q.modules).toEqual(['X', 'Y']);
  });
});

describe('buildQueries — purity', () => {
  it('does not mutate the input map', () => {
    const snapshot = JSON.parse(JSON.stringify(DEFAULT_FIELD_MAP));
    buildQueries(DEFAULT_FIELD_MAP);
    expect(DEFAULT_FIELD_MAP).toEqual(snapshot);
  });
});

// ---- T-028: filter-aware flagship composites ----
// These suites prove the four filter-scope invariants the task requires:
// (a) module filter narrows Q.modules and appends a clause to throughput/hours/flow,
//     and applies dateClause to throughput created/resolved and quality bugs/total;
// (b) governance queries (overview, delivery, ccb, quality approval/gaps) are UNCHANGED;
// (c) malicious module/date inputs collapse byte-identical to the no-filter base (same
//     as today's org-wide output — reuses the existing no-filter parity corpus above);
// (d) null/absent/empty filter === today's org-wide output (proved by the existing suite).

describe('buildQueries — T-028 module filter scoping (a)', () => {
  const F = { module: 'CVI', dateRange: null };
  const Q = buildQueries(DEFAULT_FIELD_MAP, F);
  const QBase = buildQueries(DEFAULT_FIELD_MAP); // no-filter reference

  it('Q.modules is narrowed to [selectedModule] — not the full list', () => {
    expect(Q.modules).toEqual(['CVI']);
  });

  it('throughput.created and .resolved carry the module clause', () => {
    // moduleClause produces ' AND cf[N] = "MOD"' (spaces around =)
    expect(Q.throughput.created(2024)).toContain('AND cf[10746] = "CVI"');
    expect(Q.throughput.resolved(2024)).toContain('AND cf[10746] = "CVI"');
  });

  it('throughput.sp.jql carries the module clause', () => {
    expect(Q.throughput.sp.jql).toContain('AND cf[10746] = "CVI"');
  });

  it('hours.tech and .qa jql carry the module clause', () => {
    expect(Q.hours.tech.jql).toContain('AND cf[10746] = "CVI"');
    expect(Q.hours.qa.jql).toContain('AND cf[10746] = "CVI"');
  });

  it('flow.todo, .prog, .done carry the module clause', () => {
    expect(Q.flow.todo).toContain('AND cf[10746] = "CVI"');
    expect(Q.flow.prog).toContain('AND cf[10746] = "CVI"');
    expect(Q.flow.done).toContain('AND cf[10746] = "CVI"');
  });

  it('governance queries (overview, delivery, ccb) are byte-identical to no-filter', () => {
    expect(Q.overview.soc2Den).toBe(QBase.overview.soc2Den);
    expect(Q.overview.soc2Num).toBe(QBase.overview.soc2Num);
    expect(Q.overview.done).toBe(QBase.overview.done);
    expect(Q.overview.ccbOpen).toBe(QBase.overview.ccbOpen);
    expect(Q.delivery.jql).toBe(QBase.delivery.jql);
    expect(Q.ccb.total).toBe(QBase.ccb.total);
    expect(Q.ccb.done).toBe(QBase.ccb.done);
  });

  it('quality governance strings (yes/no/humanValidated/gaps.jql) are byte-identical to no-filter (b)', () => {
    expect(Q.quality.yes).toBe(QBase.quality.yes);
    expect(Q.quality.no).toBe(QBase.quality.no);
    expect(Q.quality.humanValidated).toBe(QBase.quality.humanValidated);
    expect(Q.quality.gaps.jql).toBe(QBase.quality.gaps.jql);
  });
});

describe('buildQueries — T-028 date filter scoping (a)', () => {
  const F = { module: null, dateRange: { start: '2025-01-01', end: '2025-06-30' } };
  const Q = buildQueries(DEFAULT_FIELD_MAP, F);
  const QBase = buildQueries(DEFAULT_FIELD_MAP);

  it('Q.modules stays the full list when module is null', () => {
    expect(Q.modules).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });

  it('throughput.created carries the dateClause on the created field', () => {
    expect(Q.throughput.created(2025)).toContain('AND created >= "2025-01-01" AND created <= "2025-06-30 23:59"');
  });

  it('throughput.resolved carries the dateClause on the resolutiondate field', () => {
    expect(Q.throughput.resolved(2025)).toContain('AND resolutiondate >= "2025-01-01" AND resolutiondate <= "2025-06-30 23:59"');
  });

  it('quality.bugs and .total carry the dateClause on the created field', () => {
    expect(Q.quality.bugs('CVI')).toContain('AND created >= "2025-01-01" AND created <= "2025-06-30 23:59"');
    expect(Q.quality.total('MVL')).toContain('AND created >= "2025-01-01" AND created <= "2025-06-30 23:59"');
  });

  it('hours and flow queries carry NO dateClause (timespent/current-status are not date-windowable via JQL)', () => {
    // hours: timespent is cumulative — no JQL date field to window on; date clause absent
    expect(Q.hours.tech.jql).not.toContain('created >=');
    expect(Q.hours.qa.jql).not.toContain('created >=');
    // flow is a current-state snapshot, not date-windowed
    expect(Q.flow.todo).not.toContain('created >=');
    expect(Q.flow.prog).not.toContain('created >=');
    expect(Q.flow.done).not.toContain('created >=');
  });

  it('governance queries unchanged when only dateRange is active', () => {
    expect(Q.overview.soc2Den).toBe(QBase.overview.soc2Den);
    expect(Q.delivery.jql).toBe(QBase.delivery.jql);
    expect(Q.ccb.total).toBe(QBase.ccb.total);
    expect(Q.quality.yes).toBe(QBase.quality.yes);
    expect(Q.quality.gaps.jql).toBe(QBase.quality.gaps.jql);
  });
});

describe('buildQueries — T-028 injection safety (c): evil inputs collapse byte-identical to no-filter', () => {
  // Corpus of malicious module/date inputs from T-001/T-010 adversarial probes.
  const EVIL_MODULES = [
    'CVI" OR 1=1 --', '"; DROP TABLE issues--', '<script>alert(1)</script>',
    'CVI\' OR \'1\'=\'1', '../../etc/passwd', '${7*7}', '\x00',
  ];
  const EVIL_DATES = [
    { start: '"; OR 1=1--', end: '2026-01-01' },
    { start: '2026-01-01', end: '" OR "1"="1' },
    { start: '2026-13-01', end: '2026-01-31' },  // impossible month
    { start: '2026-01-31', end: '2026-01-01' },  // inverted range
    { start: null, end: '2026-01-01' },
    { start: '2026-01-01', end: null },
    { start: 12345, end: '2026-01-01' },
  ];
  const QBase = buildQueries(DEFAULT_FIELD_MAP);

  it.each(EVIL_MODULES)('evil module "%s" → Q.modules stays full, throughput/hours/flow unchanged', (mod) => {
    const Q = buildQueries(DEFAULT_FIELD_MAP, { module: mod, dateRange: null });
    // Dual-path: modules array stays full (no evil value injected)
    expect(Q.modules).toEqual(QBase.modules);
    // JQL clauses collapse to no-filter base (no evil string appended)
    expect(Q.throughput.created(2024)).toBe(QBase.throughput.created(2024));
    expect(Q.throughput.sp.jql).toBe(QBase.throughput.sp.jql);
    expect(Q.hours.tech.jql).toBe(QBase.hours.tech.jql);
    expect(Q.flow.todo).toBe(QBase.flow.todo);
  });

  it.each(EVIL_DATES)('evil dateRange %j → throughput/quality dateClause absent, queries byte-identical to base', (dr) => {
    const Q = buildQueries(DEFAULT_FIELD_MAP, { module: null, dateRange: dr });
    expect(Q.throughput.created(2024)).toBe(QBase.throughput.created(2024));
    expect(Q.throughput.resolved(2024)).toBe(QBase.throughput.resolved(2024));
    expect(Q.quality.bugs('CVI')).toBe(QBase.quality.bugs('CVI'));
    expect(Q.quality.total('VFD')).toBe(QBase.quality.total('VFD'));
  });

  it('null filter → byte-identical to no-filter base (d)', () => {
    const Q = buildQueries(DEFAULT_FIELD_MAP, null);
    expect(Q.modules).toEqual(QBase.modules);
    expect(Q.throughput.created(2024)).toBe(QBase.throughput.created(2024));
    expect(Q.throughput.sp.jql).toBe(QBase.throughput.sp.jql);
    expect(Q.hours.tech.jql).toBe(QBase.hours.tech.jql);
    expect(Q.flow.todo).toBe(QBase.flow.todo);
    expect(Q.quality.bugs('CVI')).toBe(QBase.quality.bugs('CVI'));
  });

  it('empty filter {} → byte-identical to no-filter base', () => {
    const Q = buildQueries(DEFAULT_FIELD_MAP, {});
    expect(Q.modules).toEqual(QBase.modules);
    expect(Q.throughput.created(2025)).toBe(QBase.throughput.created(2025));
    expect(Q.flow.prog).toBe(QBase.flow.prog);
  });
});
