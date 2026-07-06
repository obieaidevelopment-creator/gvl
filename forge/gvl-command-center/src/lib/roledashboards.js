// Pure preset-dashboard library — no I/O (unit-testable without mocking @forge/api).
// T-043 Slice 2: role-dashboard seed for the CustomDashboards surface.
// T-044 Slice 1: roadmap preset appended (additive, config-only).
// T-044 Slice 2b: DORA dashboard preset appended + metricTile() helper.
// T-044 Slice 2c: RICE Prioritization dashboard appended (additive).
//
// PRESET_DASHBOARDS: the 6 role dashboards + roadmap + dora + rice = 9 total.
//   Each is {id, name, preset:true, gadgets:[{key, config, colSpan}]}.
//   - gvl-issue-list tiles: config = {jql, fields, maxResults, title}
//   - gvl-report tiles:     config = reportDef ({name,source,measure,dimensions,viz})
//   - gvl-metric-tile tiles: config = {metricId, title, sparkline?}
//   - gvl-sle tiles:        config = {targetDays, targetPct}
//   - gvl-chart tiles:      config = {metricId, title}
//   Sources use literal JQL (Decision F-6 — not sandbox filter ids; env-portable).
//   P1b tiles (#8 defect-trend, #12 my-tasks) are omitted until Slice 3.
//   Native sprint gadgets (#10/#11) have no CC equivalent and are excluded (F-2).
//   2-D matrices (#4 workload, #18 module-streams) are reduced to 1-dim bar (F-1).
//
// PRESET_DASHBOARD_IDS: Set<string> of all preset ids — used by customdashboardservice
//   saveCustomDashboards to filter presets before storage.set (they are never persisted;
//   code is source of truth, redeployable).
// T-044 Slice 2c: rice preset appended (additive). Total: 9.

// ── gvl-issue-list helper ────────────────────────────────────────────────────

function issueList(jql, fields, title, maxResults = 5) {
  return { key: 'gvl-issue-list', config: { jql, fields, maxResults, title }, colSpan: 1 };
}

// ── gvl-metric-tile helper ───────────────────────────────────────────────────

function metricTile(metricId, title, extra = {}, colSpan = 1) {
  return { key: 'gvl-metric-tile', config: { metricId, title, ...extra }, colSpan };
}

// ── gvl-report helper ────────────────────────────────────────────────────────

function report(name, jql, dimField, vizType, colSpan = 1) {
  return {
    key: 'gvl-report',
    config: {
      name,
      source: { type: 'jql', jql },
      measure: { agg: 'count' },
      dimensions: [{ field: dimField, kind: 'field' }],
      viz: { type: vizType },
    },
    colSpan,
  };
}

// ── Role dashboards (section C) ───────────────────────────────────────────────

export const PRESET_DASHBOARDS = [
  // Dev Manager (EM 10404): workload distribution + SOC2 peer review + blocked devs
  {
    id: 'role-dev-manager',
    name: 'Dev Manager',
    preset: true,
    gadgets: [
      // #4 Active Workload Distribution (2-D → 1-dim bar, F-1)
      report(
        'Active Workload Distribution',
        'project=UGVL AND status in ("In Progress","In Test","Failed Testing")',
        'assignee',
        'bar',
        2,
      ),
      // #5 SOC2 Resolved Missing Peer Review
      issueList(
        'project=UGVL AND status=Resolved AND cf[10131] is EMPTY',
        ['assignee', 'status'],
        'SOC2 Resolved Missing Peer Review',
      ),
      // #6 Blocked Developers Queue
      issueList(
        'project=UGVL AND status=Blocked',
        ['assignee', 'status'],
        'Blocked Developers Queue',
      ),
    ],
  },

  // SLT / Executive (Exec 10300): module streams + CAPEX/OPEX + at-risk initiatives
  {
    id: 'role-slt',
    name: 'SLT / Executive',
    preset: true,
    gadgets: [
      // #18 Status Distribution across Module Streams (2-D → 1-dim bar, F-1)
      report(
        'Module Streams by Status',
        'project=UGVL AND cf[10746] is not EMPTY',
        'customfield_10746',
        'bar',
        2,
      ),
      // #19 CAPEX/OPEX Distribution
      report(
        'CAPEX/OPEX Distribution',
        'project=UGVL AND cf[10663] is not EMPTY',
        'customfield_10663',
        'pie',
      ),
      // #20 At-Risk / Blocked Initiatives
      issueList(
        'project=UGVL AND issuetype=Initiative AND status=Blocked',
        ['priority', 'status'],
        'At-Risk / Blocked Initiatives',
      ),
    ],
  },

  // Product Manager (PM 10403): missing PRD link + backlog priority + resourcing
  {
    id: 'role-pm',
    name: 'Product Manager',
    preset: true,
    gadgets: [
      // #1 Initiatives Missing PRD Link
      issueList(
        'project=UGVL AND issuetype in (Initiative,Project) AND cf[10700] is EMPTY',
        ['priority', 'status'],
        'Initiatives Missing PRD Link',
      ),
      // #2 Backlog Prioritization
      report(
        'Backlog by Priority',
        'project=UGVL AND status in ("To Do","On Deck")',
        'priority',
        'pie',
      ),
      // #3 Resourcing Strategy Allocation
      report(
        'Resourcing Strategy Allocation',
        'project=UGVL AND cf[10661] is not EMPTY',
        'customfield_10661',
        'pie',
      ),
    ],
  },

  // QA Manager (QA 10405): active QA queue + failing QA cycles (#8 defect trend P1b)
  {
    id: 'role-qa-manager',
    name: 'QA Manager',
    preset: true,
    gadgets: [
      // #7 Active QA Queue
      issueList(
        'project=UGVL AND status="In Test"',
        ['priority', 'assignee'],
        'Active QA Queue',
      ),
      // #9 Issues Failing QA Cycles
      issueList(
        'project=UGVL AND status="Failed Testing"',
        ['assignee', 'priority'],
        'Issues Failing QA Cycles',
      ),
      // #8 Defect Resolution Trends → P1b (engine date-bucket gap; omitted here)
    ],
  },

  // Team (Team 10406): blocked items in sprint (#10/#11 native; #12 asUser P1b)
  {
    id: 'role-team',
    name: 'Team',
    preset: true,
    gadgets: [
      // #10 Sprint Health substitute — engine bar (native gadget not portable, F-2)
      report(
        'Current Sprint by Status',
        'project = UGVL AND Sprint in openSprints()',
        'status',
        'bar',
        2,
      ),
      // #13 Blocked Items in Sprint
      issueList(
        'project=UGVL AND Sprint in openSprints() AND status=Blocked',
        ['assignee', 'priority'],
        'Blocked Items in Sprint',
      ),
      // #11 Sprint Burndown → no CC equivalent (native, F-2)
      // #12 My Active Tasks → asUser P1b (F-3)
    ],
  },

  // CCB / Release Manager (CCB 10407): pending queue + outcomes + post-mortems + missing TRD
  // T-045: CCB (project id 10333, 46 issues) migrated into UGVL as "Change Request" (36, former
  // Tasks) and "Post-Mortem" (10) issue types, then archived — project=CCB now returns ZERO
  // issues (false-zero risk). Every tile below is rewired to project=UGVL, scoped by issuetype
  // NAME (never id — sandbox/prod issuetype ids differ). Approvals/outcomes/TRD tiles are
  // Change-Request-only (approval + release-doc concepts don't apply to post-mortems); the
  // post-mortem tile is Post-Mortem-only (already was).
  {
    id: 'role-ccb',
    name: 'CCB / Release Manager',
    preset: true,
    gadgets: [
      // #14 Pending CCB Approvals Queue (duedate included — F-4 extends allowlist)
      issueList(
        'project=UGVL AND issuetype="Change Request" AND status!=Done',
        ['priority', 'status', 'duedate'],
        'Pending CCB Approvals Queue',
      ),
      // #15 Change Success vs Failure Rate
      report(
        'Change Outcomes by Resolution',
        'project=UGVL AND issuetype="Change Request" AND status=Done',
        'resolution',
        'pie',
      ),
      // #16 Open Post-Mortem Investigations
      issueList(
        'project=UGVL AND issuetype="Post-Mortem" AND status!=Done',
        ['priority', 'status'],
        'Open Post-Mortem Investigations',
      ),
      // #17 Approved Releases Missing TRD (duedate included — F-4)
      issueList(
        'project=UGVL AND issuetype="Change Request" AND status="Done" AND resolution=Approved AND cf[10699] is EMPTY',
        ['status', 'duedate'],
        'Approved Releases Missing TRD',
      ),
    ],
  },

  // ── T-044 Slice 1: Roadmap dashboard ────────────────────────────────────────
  // Population: Initiatives (3) + Projects (5) = 8 items.
  // Sort key: cf[10015] (Start date) — 8/8 coverage, the only field fully populated
  // across both issuetypes. ORDER BY is passed raw to getIssues → issueservice.js
  // and is honored (issueservice.js:22 passes JQL unmodified).
  // maxResults:10 overrides issueList() default of 5 (roadmap has ~8 items).
  {
    id: 'roadmap',
    name: 'Roadmap',
    preset: true,
    gadgets: [
      // TILE 1 — ordered roadmap list (Initiative + Project, sorted by Start date)
      {
        key: 'gvl-issue-list',
        config: {
          jql: 'project = UGVL AND issuetype in (Initiative, Project) ORDER BY cf[10015] ASC',
          fields: ['status'],
          maxResults: 10,
          title: 'Roadmap — by start date',
        },
        colSpan: 2,
      },
      // TILE 2 — roadmap health (count-by-status bar chart)
      report(
        'Roadmap health',
        'project = UGVL AND issuetype in (Initiative, Project)',
        'status',
        'bar',
        2,
      ),
    ],
  },

  // ── T-044 Slice 2b: DORA / Delivery Performance dashboard ───────────────────
  // Composition follows design doc B.1. Additive — no new manifest/scope.
  // Deployment Frequency omitted (BLOCKED: needs Fix-Version resolver, Slice 6).
  // Proxy caveats are baked into tile titles per E-DORA-3:
  //   CFR — "(rework proxy)"; MTTR — "(Bug create→resolve)"
  // Throughput subtitle notes it is median over ACTIVE weeks (not calendar weeks).
  {
    id: 'dora',
    name: 'DORA / Delivery Performance',
    preset: true,
    gadgets: [
      // — DORA cores —
      metricTile('lead-time-median', 'Lead Time for Changes', { sparkline: true }),
      metricTile('change-failure-rate', 'Change Failure Rate (rework proxy)', { sparkline: true }),
      metricTile('mttr-bug', 'MTTR (Bug create→resolve)', { sparkline: true }),
      // — Supporting flow —
      // Cycle time p50/p85 + attainment via the flagship gvl-sle gadget (colSpan 2)
      { key: 'gvl-sle', config: { targetDays: 14, targetPct: 85 }, colSpan: 2 },
      // Throughput: median over active ISO weeks (excludes zero-delivery weeks)
      metricTile('throughput-weekly', 'Throughput / week (median active weeks)', { sparkline: true }),
      // WIP Age distribution — series render via gvl-chart (colSpan 2)
      { key: 'gvl-chart', config: { metricId: 'aging-wip', title: 'WIP Age' }, colSpan: 2 },
    ],
  },

  // ── T-044 Slice 2c: RICE Prioritization dashboard ────────────────────────────
  // Ranks the 12 UGVL Projects by their stored RICE Score (customfield_11021),
  // computed live by a Jira automation rule (Reach×Impact×Confidence/100÷Effort).
  // Fields ship EMPTY until the owner fills the four inputs on each Project issue —
  // IssueListView renders null scores as "—" (honest empty, never fabricates 0).
  // Additive: reuses gvl-issue-list via scoreField — no new manifest scope/module.
  {
    id: 'rice',
    name: 'RICE Prioritization',
    preset: true,
    gadgets: [
      {
        key: 'gvl-issue-list',
        config: {
          jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
          fields: ['status'],
          scoreField: 'customfield_11021',
          maxResults: 15,
          title: 'Projects by RICE Score',
          subtitle: 'Scores populate as Reach / Impact / Confidence / Effort are filled on each Project',
        },
        colSpan: 2,
      },
    ],
  },
];

// Set of preset ids — O(1) membership check in saveCustomDashboards.
export const PRESET_DASHBOARD_IDS = new Set(PRESET_DASHBOARDS.map((d) => d.id));
