// Pure JQL / field-reference builder for the getData resolver. Every custom-field id,
// issue-type id, module name and project key comes from the effective field map (1B-2),
// so one definition serves sandbox and prod — only the map differs. No @forge/* imports.
// The runtime consumer is src/index.js getData; the parity contract (default-map output
// === today's literals) is pinned by src/lib/queries.test.js. Self-contained by design:
// it deliberately does NOT reuse registry.js (intentional duplication, independently tested).
// T-028 exception: moduleClause + dateClause are IMPORTED from registry.js rather than
// duplicated here — these are the authoritative injection sinks (MODULES allowlist + isIsoDate)
// and reusing them is explicitly required to avoid creating a second injection surface.
import { cfJql, customfieldKey } from './fieldmap';
import { MODULES } from './filters';
import { moduleClause, dateClause } from './registry';

const STD = 'issuetype in standardIssueTypes()';
// T-045: the migrated-CCB issue-type set, by literal NAME (not id — sandbox/prod issuetype ids
// differ; JQL type-name literals are already this codebase's convention, e.g. issuetype=Bug,
// issuetype in (Project,Epic) above). Post-migration, CCB's 46 issues live in these two types
// inside m.projects.ccb (which now points at the same project as m.projects.main).
const CCB_TYPES = 'issuetype in ("Change Request","Post-Mortem")';

// buildQueries(m, filter?)
// filter: optional {module:string|null, dateRange:{start,end}|null} from the dashboard global
// filter. When absent or null → produces byte-identical org-wide output to today (invariant d).
// Module routing: MODULES allowlist (via moduleClause AND modules-array check below) prevents
// injection — an invalid module produces '' (no clause) AND keeps the full modules list.
// Date routing: isIsoDate + start≤end guards inside dateClause prevent injection.
export function buildQueries(m, filter = null) {
  const P = m.projects.main;
  const C = m.projects.ccb;
  const cf = m.customFields;
  const it = m.issueTypes;
  const keys = {
    module: customfieldKey(cf.module),
    slip: customfieldKey(cf.slip),
    sp: customfieldKey(cf.sp),
  };

  // Narrow the modules list to the selected module when the filter names one that passes the
  // MODULES allowlist. Uses the SAME allowlist that moduleClause uses internally — not a new
  // injection surface. An invalid/evil module keeps the full org-wide list (dual-path proof: the
  // evil value is rejected here AND produces '' in the clause → byte-identical to no-filter base).
  const filteredModules = (filter?.module && MODULES.includes(filter.module))
    ? [filter.module]
    : [...m.modules];

  // Convenience shorthands for the current filter's module and date clauses.
  const modClause = moduleClause(filter, m);  // '' when no/invalid module
  const dtCreated = dateClause(filter, 'created');           // '' when no/invalid date range
  const dtResolved = dateClause(filter, 'resolutiondate');   // '' when no/invalid date range

  return {
    modules: filteredModules,
    keys,
    // ---- Governance / org-wide queries — intentionally UNFILTERED (D-020) ----
    overview: {
      soc2Den: `project=${P} AND statusCategory=Done AND ${cfJql(cf.reqAppr)}="Yes"`,
      soc2Num: `project=${P} AND statusCategory=Done AND ${cfJql(cf.reqAppr)}="Yes" AND ${cfJql(cf.implBy)} is not EMPTY`,
      done: `project=${P} AND statusCategory=Done AND ${STD}`,
      total: `project=${P} AND ${STD}`,
      resolved180: `project=${P} AND resolutiondate >= -180d AND ${STD}`,
      // T-045: CCB migrated into UGVL as "Change Request"/"Post-Mortem" issue types (project=CCB
      // is archived and now false-zero) — CCB_TYPES below narrows every ccb.* query to the
      // migrated population by NAME (never id — sandbox/prod issuetype ids differ).
      ccbOpen: `project=${C} AND ${CCB_TYPES} AND statusCategory != Done`,
      lead: { jql: `project=${P} AND resolutiondate is not EMPTY`, fields: ['created', 'resolutiondate'], cap: 1200 },
    },
    // ---- Hours — filter-scoped (T-028 / D-020): module clause only; timespent is cumulative,
    //      no JQL date field exists for the logged-hours window ----
    hours: {
      tech: { jql: `project=${P} AND issuetype=${it.techTask} AND timespent>0${modClause}`, fields: ['assignee', 'timespent'], cap: 1500 },
      qa: { jql: `project=${P} AND issuetype=${it.qaTask} AND timespent>0${modClause}`, fields: ['assignee', 'timespent'], cap: 1500 },
    },
    // ---- Delivery — intentionally org-wide (D-020: not in the filter-scope list) ----
    delivery: {
      jql: `project=${P} AND issuetype in (Project,Epic) AND ${cfJql(cf.slip)} is not EMPTY`,
      fields: [keys.slip, keys.module, 'summary', 'status'],
      cap: 200,
    },
    // ---- Throughput — filter-scoped (T-028 / D-020): module + date on created/resolved ----
    throughput: {
      created: (y) => `project=${P} AND ${STD} AND created >= "${y}-01-01" AND created <= "${y}-12-31"${modClause}${dtCreated}`,
      resolved: (y) => `project=${P} AND ${STD} AND resolutiondate >= "${y}-01-01" AND resolutiondate <= "${y}-12-31"${modClause}${dtResolved}`,
      sp: { jql: `project=${P} AND ${cfJql(cf.sp)} is not EMPTY${modClause}`, fields: [keys.sp, keys.module, 'statusCategory'], cap: 1000 },
    },
    // ---- Quality — defect metrics filter-scoped; governance (approval/gaps) org-wide (D-020) ----
    quality: {
      // bugs/total already include the per-module clause; dateClause adds the date window.
      // Module-scoping of the loop is handled by filteredModules above — quality() iterates only
      // the modules in Q.modules, so only the selected module is computed when filter is active.
      bugs: (mod) => `project=${P} AND issuetype=Bug AND ${cfJql(cf.module)}="${mod}"${dtCreated}`,
      total: (mod) => `project=${P} AND issuetype in (Story,Bug,"Tech Debt") AND ${cfJql(cf.module)}="${mod}"${dtCreated}`,
      // Approval + SOC2-gap governance metrics — intentionally UNFILTERED (D-020 §b) ----
      yes: `project=${P} AND ${cfJql(cf.reqAppr)}="Yes"`,
      no: `project=${P} AND ${cfJql(cf.reqAppr)}="No"`,
      humanValidated: `project=${P} AND ${cfJql(cf.humanVal)} is not EMPTY`,
      gaps: {
        jql: `project=${P} AND statusCategory=Done AND ${cfJql(cf.reqAppr)}="Yes" AND ${cfJql(cf.implBy)} is EMPTY`,
        fields: ['summary', keys.module],
        cap: 50,
      },
    },
    // ---- Flow — filter-scoped (T-028 / D-020): module clause only; flow is a snapshot of
    //      current status — a date window on a current-state query would be meaningless ----
    flow: {
      todo: `project=${P} AND statusCategory="To Do" AND ${STD}${modClause}`,
      prog: `project=${P} AND statusCategory="In Progress" AND ${STD}${modClause}`,
      done: `project=${P} AND statusCategory=Done AND ${STD}${modClause}`,
    },
    // ---- CCB — intentionally org-wide (D-020: not module-dimensioned). T-045: migrated into
    // m.projects.ccb (post-migration == m.projects.main) as Change Request/Post-Mortem issue
    // types; every query below is scoped by CCB_TYPES so it reads the migrated population, not
    // the archived CCB project (which now false-zeros). ----
    ccb: {
      // total/done/pending: the whole migrated CCB population (both types) — same semantics
      // as the pre-migration "all CCB issues" queries.
      total: `project=${C} AND ${CCB_TYPES}`,
      done: `project=${C} AND ${CCB_TYPES} AND statusCategory=Done`,
      pending: `project=${C} AND ${CCB_TYPES} AND statusCategory != Done`,
      // Already type-scoped to Post-Mortem only — just needed the new project.
      postmortems: `project=${C} AND issuetype="Post-Mortem"`,
      // TRD (Technical Requirements Doc) is a Change-Request-only concept (mirrors
      // roledashboards.js's CR-scoped "Approved Releases Missing TRD" tile) — narrowed from
      // "all CCB Done" to "Change Request Done" so Done Post-Mortems (which never carried a
      // TRD) no longer inflate this count.
      trdMissing: `project=${C} AND issuetype="Change Request" AND statusCategory=Done AND ${cfJql(cf.ccbTrd)} is EMPTY`,
      // G1 F1 fix: CR-only Done count — the SAME population trdMissing is computed against.
      // This is the correct trdCoveragePct denominator (format.js). `done` above stays
      // both-type (CR+PM) — it feeds `success` for the (correct) both-type successRatePct.
      // Using `done`/`success+fail` as the TRD-coverage denominator would let Done
      // Post-Mortems (excluded from trdMissing) pad the denominator while silently counting
      // as TRD-compliant, inflating the coverage percentage.
      crDone: `project=${C} AND issuetype="Change Request" AND statusCategory=Done`,
      // Resolution outcome can apply to either type — keeps the combined population.
      fail: `project=${C} AND ${CCB_TYPES} AND statusCategory=Done AND resolution in ("Won't Do","Declined","Cannot Reproduce")`,
    },
  };
}
