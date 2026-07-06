// Tests for src/lib/roledashboards.js — pure preset-dashboard lib (T-043 Slice 2 + T-044 Slice 1).
// No I/O — no mocks required. Tests the data contracts for PRESET_DASHBOARDS and
// PRESET_DASHBOARD_IDS; the customdashboardservice merge/filter tests are in
// customdashboardservice.test.js.
import { describe, it, expect } from 'vitest';
import { PRESET_DASHBOARDS, PRESET_DASHBOARD_IDS } from './roledashboards';

describe('PRESET_DASHBOARDS', () => {
  it('exports exactly 9 dashboards (6 role + roadmap + dora + rice)', () => {
    expect(PRESET_DASHBOARDS).toHaveLength(9);
  });

  it('the 6 role dashboards all have ids starting with role-', () => {
    const roleDashboards = PRESET_DASHBOARDS.filter((d) => !['roadmap', 'dora', 'rice'].includes(d.id));
    expect(roleDashboards).toHaveLength(6);
    for (const d of roleDashboards) {
      expect(d.id).toMatch(/^role-/);
    }
  });

  it('each dashboard has preset:true', () => {
    for (const d of PRESET_DASHBOARDS) {
      expect(d.preset).toBe(true);
    }
  });

  it('dashboard ids are unique', () => {
    const ids = PRESET_DASHBOARDS.map((d) => d.id);
    expect(new Set(ids).size).toBe(9);
  });

  it('exports the expected 6 role-* dashboard ids plus roadmap, dora, and rice', () => {
    const ids = new Set(PRESET_DASHBOARDS.map((d) => d.id));
    expect(ids.has('role-dev-manager')).toBe(true);
    expect(ids.has('role-slt')).toBe(true);
    expect(ids.has('role-pm')).toBe(true);
    expect(ids.has('role-qa-manager')).toBe(true);
    expect(ids.has('role-team')).toBe(true);
    expect(ids.has('role-ccb')).toBe(true);
    expect(ids.has('roadmap')).toBe(true);
    expect(ids.has('dora')).toBe(true);
    expect(ids.has('rice')).toBe(true);
  });

  it('each dashboard has a non-empty name', () => {
    for (const d of PRESET_DASHBOARDS) {
      expect(typeof d.name).toBe('string');
      expect(d.name.trim()).toBeTruthy();
    }
  });

  it('each dashboard has a gadgets array', () => {
    for (const d of PRESET_DASHBOARDS) {
      expect(Array.isArray(d.gadgets)).toBe(true);
      expect(d.gadgets.length).toBeGreaterThan(0);
    }
  });

  it('role/roadmap dashboards use only gvl-issue-list or gvl-report gadget keys', () => {
    const validKeys = new Set(['gvl-issue-list', 'gvl-report']);
    for (const d of PRESET_DASHBOARDS.filter((d) => d.id !== 'dora')) {
      for (const g of d.gadgets) {
        expect(validKeys.has(g.key), `${d.id} gadget key "${g.key}" not in allowed set`).toBe(true);
      }
    }
  });

  it('dora dashboard uses gvl-metric-tile, gvl-sle, gvl-chart gadget keys', () => {
    const dora = PRESET_DASHBOARDS.find((d) => d.id === 'dora');
    const doraKeys = new Set(dora.gadgets.map((g) => g.key));
    expect(doraKeys.has('gvl-metric-tile')).toBe(true);
    // also allows gvl-sle and/or gvl-chart per the design doc
    for (const g of dora.gadgets) {
      expect(['gvl-metric-tile', 'gvl-sle', 'gvl-chart'].includes(g.key),
        `dora gadget key "${g.key}" not in expected set`).toBe(true);
    }
  });

  it('gvl-issue-list gadgets have a non-empty jql string and a fields array', () => {
    for (const d of PRESET_DASHBOARDS) {
      for (const g of d.gadgets) {
        if (g.key === 'gvl-issue-list') {
          expect(typeof g.config.jql, `${d.id} issue-list missing jql`).toBe('string');
          expect(g.config.jql.trim()).toBeTruthy();
          expect(Array.isArray(g.config.fields), `${d.id} issue-list fields not array`).toBe(true);
        }
      }
    }
  });

  it('gvl-report gadgets have a valid reportDef: source.type===jql, measure.agg===count, 1 dimension, viz.type', () => {
    for (const d of PRESET_DASHBOARDS) {
      for (const g of d.gadgets) {
        if (g.key === 'gvl-report') {
          const c = g.config;
          expect(c.source.type, `${d.id} report source.type`).toBe('jql');
          expect(typeof c.source.jql).toBe('string');
          expect(c.source.jql.trim()).toBeTruthy();
          expect(c.measure.agg, `${d.id} report measure.agg`).toBe('count');
          expect(c.dimensions, `${d.id} report dimensions`).toHaveLength(1);
          expect(typeof c.dimensions[0].field).toBe('string');
          expect(typeof c.viz.type, `${d.id} report viz.type`).toBe('string');
        }
      }
    }
  });

  it('each gadget has a colSpan of 1 or 2', () => {
    for (const d of PRESET_DASHBOARDS) {
      for (const g of d.gadgets) {
        expect([1, 2].includes(g.colSpan), `${d.id} colSpan ${g.colSpan} not 1 or 2`).toBe(true);
      }
    }
  });
});

describe('role-team dashboard — de-blank (T-043b)', () => {
  const team = PRESET_DASHBOARDS.find((d) => d.id === 'role-team');

  it('role-team has exactly 2 gadgets', () => {
    expect(team.gadgets).toHaveLength(2);
  });

  it('first gadget is a gvl-report (Current Sprint by Status)', () => {
    const g = team.gadgets[0];
    expect(g.key).toBe('gvl-report');
    expect(g.config.dimensions[0].field).toBe('status');
    expect(g.config.source.jql).toMatch(/openSprints\(\)/);
    expect(g.config.measure.agg).toBe('count');
    expect(g.config.viz.type).toBe('bar');
  });

  it('second gadget is the gvl-issue-list blocked-in-sprint tile', () => {
    const g = team.gadgets[1];
    expect(g.key).toBe('gvl-issue-list');
    expect(g.config.title).toBe('Blocked Items in Sprint');
    expect(g.config.jql).toMatch(/status=Blocked/);
  });
});

describe('other dashboards gadget counts are unchanged (guard)', () => {
  const byId = Object.fromEntries(PRESET_DASHBOARDS.map((d) => [d.id, d]));

  it('role-dev-manager has 3 gadgets', () => {
    expect(byId['role-dev-manager'].gadgets).toHaveLength(3);
  });
  it('role-slt has 3 gadgets', () => {
    expect(byId['role-slt'].gadgets).toHaveLength(3);
  });
  it('role-pm has 3 gadgets', () => {
    expect(byId['role-pm'].gadgets).toHaveLength(3);
  });
  it('role-qa-manager has 2 gadgets', () => {
    expect(byId['role-qa-manager'].gadgets).toHaveLength(2);
  });
  it('role-ccb has 4 gadgets', () => {
    expect(byId['role-ccb'].gadgets).toHaveLength(4);
  });
  it('role-team has 2 gadgets', () => {
    expect(byId['role-team'].gadgets).toHaveLength(2);
  });
});

// T-045: CCB (project id 10333, 46 issues) was migrated into UGVL as "Change Request"
// (36, former Tasks) and "Post-Mortem" (10) issue types, then archived — project=CCB now
// returns ZERO issues (false-zero risk). Every role-ccb tile must read the migrated location.
describe('role-ccb dashboard — T-045 CCB→UGVL migration rewire', () => {
  const ccbDash = PRESET_DASHBOARDS.find((d) => d.id === 'role-ccb');
  const jqlOf = (gadget) => (gadget.key === 'gvl-report' ? gadget.config.source.jql : gadget.config.jql);

  it('no tile references the archived CCB project (case-insensitive project=CCB or CCB- key)', () => {
    for (const g of ccbDash.gadgets) {
      const jql = jqlOf(g);
      expect(jql).not.toMatch(/project\s*=\s*CCB\b/i);
      expect(jql).not.toMatch(/\bCCB-\d/);
    }
  });

  it('every tile targets project=UGVL', () => {
    for (const g of ccbDash.gadgets) {
      expect(jqlOf(g)).toContain('project=UGVL');
    }
  });

  it('Pending CCB Approvals Queue is scoped to Change Request (approvals are a CR concept)', () => {
    const g = ccbDash.gadgets.find((x) => x.config.title === 'Pending CCB Approvals Queue');
    expect(g.config.jql).toBe('project=UGVL AND issuetype="Change Request" AND status!=Done');
  });

  it('Change Outcomes by Resolution report is scoped to Change Request', () => {
    const g = ccbDash.gadgets.find((x) => x.config.name === 'Change Outcomes by Resolution');
    expect(g.config.source.jql).toBe('project=UGVL AND issuetype="Change Request" AND status=Done');
  });

  it('Open Post-Mortem Investigations is scoped to Post-Mortem', () => {
    const g = ccbDash.gadgets.find((x) => x.config.title === 'Open Post-Mortem Investigations');
    expect(g.config.jql).toBe('project=UGVL AND issuetype="Post-Mortem" AND status!=Done');
  });

  it('Approved Releases Missing TRD is scoped to Change Request (TRD is a CR/release concept)', () => {
    const g = ccbDash.gadgets.find((x) => x.config.title === 'Approved Releases Missing TRD');
    expect(g.config.jql).toBe('project=UGVL AND issuetype="Change Request" AND status="Done" AND resolution=Approved AND cf[10699] is EMPTY');
  });

  it('issue types are named literals, never numeric issuetype ids (sandbox/prod ids differ)', () => {
    for (const g of ccbDash.gadgets) {
      const jql = jqlOf(g);
      expect(jql).not.toMatch(/issuetype\s*=\s*\d/);
      expect(jql).not.toMatch(/issuetype\s+in\s*\(\s*\d/);
    }
  });
});

describe('roadmap dashboard — T-044 Slice 1', () => {
  const roadmap = PRESET_DASHBOARDS.find((d) => d.id === 'roadmap');

  it('roadmap dashboard exists in PRESET_DASHBOARDS', () => {
    expect(roadmap).toBeDefined();
  });

  it('roadmap has id "roadmap" and preset:true', () => {
    expect(roadmap.id).toBe('roadmap');
    expect(roadmap.preset).toBe(true);
  });

  it('roadmap name is "Roadmap"', () => {
    expect(roadmap.name).toBe('Roadmap');
  });

  it('roadmap has exactly 2 gadgets', () => {
    expect(roadmap.gadgets).toHaveLength(2);
  });

  it('first gadget is gvl-issue-list with roadmap JQL (Initiative/Project) ORDER BY cf[10015] ASC', () => {
    const g = roadmap.gadgets[0];
    expect(g.key).toBe('gvl-issue-list');
    expect(g.config.jql).toContain('issuetype in (Initiative, Project)');
    expect(g.config.jql).toContain('ORDER BY cf[10015] ASC');
    expect(g.config.jql).toContain('project = UGVL');
  });

  it('first gadget (roadmap list) has maxResults:10', () => {
    const g = roadmap.gadgets[0];
    expect(g.config.maxResults).toBe(10);
  });

  it('first gadget (roadmap list) has fields array including status', () => {
    const g = roadmap.gadgets[0];
    expect(Array.isArray(g.config.fields)).toBe(true);
    expect(g.config.fields).toContain('status');
  });

  it('first gadget (roadmap list) has colSpan:2', () => {
    expect(roadmap.gadgets[0].colSpan).toBe(2);
  });

  it('second gadget is gvl-report with dimension status and viz bar', () => {
    const g = roadmap.gadgets[1];
    expect(g.key).toBe('gvl-report');
    expect(g.config.measure.agg).toBe('count');
    expect(g.config.dimensions[0].field).toBe('status');
    expect(g.config.viz.type).toBe('bar');
  });

  it('second gadget (roadmap health) source JQL covers Initiative/Project population', () => {
    const g = roadmap.gadgets[1];
    expect(g.config.source.type).toBe('jql');
    expect(g.config.source.jql).toContain('issuetype in (Initiative, Project)');
    expect(g.config.source.jql).toContain('project = UGVL');
  });

  it('second gadget (roadmap health) has colSpan:2', () => {
    expect(roadmap.gadgets[1].colSpan).toBe(2);
  });
});

describe('dora dashboard — T-044 Slice 2b', () => {
  const dora = PRESET_DASHBOARDS.find((d) => d.id === 'dora');

  it('dora dashboard exists in PRESET_DASHBOARDS', () => {
    expect(dora).toBeDefined();
  });

  it('dora has id "dora" and preset:true', () => {
    expect(dora.id).toBe('dora');
    expect(dora.preset).toBe(true);
  });

  it('dora name is "DORA / Delivery Performance"', () => {
    expect(dora.name).toBe('DORA / Delivery Performance');
  });

  it('dora has exactly 6 gadgets', () => {
    expect(dora.gadgets).toHaveLength(6);
  });

  it('dora contains a gvl-metric-tile for lead-time-median', () => {
    const tile = dora.gadgets.find((g) => g.key === 'gvl-metric-tile' && g.config.metricId === 'lead-time-median');
    expect(tile).toBeDefined();
    expect(typeof tile.config.title).toBe('string');
    expect(tile.config.title.trim()).toBeTruthy();
  });

  it('dora contains a gvl-metric-tile for change-failure-rate', () => {
    const tile = dora.gadgets.find((g) => g.key === 'gvl-metric-tile' && g.config.metricId === 'change-failure-rate');
    expect(tile).toBeDefined();
    expect(typeof tile.config.title).toBe('string');
    expect(tile.config.title.trim()).toBeTruthy();
  });

  it('dora contains a gvl-metric-tile for mttr-bug', () => {
    const tile = dora.gadgets.find((g) => g.key === 'gvl-metric-tile' && g.config.metricId === 'mttr-bug');
    expect(tile).toBeDefined();
    expect(typeof tile.config.title).toBe('string');
    expect(tile.config.title.trim()).toBeTruthy();
  });

  it('dora contains a gvl-metric-tile for throughput-weekly', () => {
    const tile = dora.gadgets.find((g) => g.key === 'gvl-metric-tile' && g.config.metricId === 'throughput-weekly');
    expect(tile).toBeDefined();
    expect(typeof tile.config.title).toBe('string');
    expect(tile.config.title.trim()).toBeTruthy();
  });

  it('dora contains a gvl-sle gadget for cycle time', () => {
    const sle = dora.gadgets.find((g) => g.key === 'gvl-sle');
    expect(sle).toBeDefined();
    expect(sle.config.targetDays).toBeDefined();
    expect(sle.config.targetPct).toBeDefined();
  });

  it('dora contains a gvl-chart for aging-wip', () => {
    const chart = dora.gadgets.find((g) => g.key === 'gvl-chart' && g.config.metricId === 'aging-wip');
    expect(chart).toBeDefined();
    expect(typeof chart.config.title).toBe('string');
    expect(chart.config.title.trim()).toBeTruthy();
  });

  it('all dora gadgets have colSpan of 1 or 2', () => {
    for (const g of dora.gadgets) {
      expect([1, 2].includes(g.colSpan), `dora gadget key "${g.key}" colSpan ${g.colSpan} not 1 or 2`).toBe(true);
    }
  });

  it('dora is in PRESET_DASHBOARD_IDS (never persisted)', () => {
    expect(PRESET_DASHBOARD_IDS.has('dora')).toBe(true);
  });
});

describe('issueList() helper — maxResults default (T-044)', () => {
  it('role dashboards using issueList() without explicit maxResults get maxResults:5', () => {
    // spot-check several existing role dashboard issue-list tiles
    const dm = PRESET_DASHBOARDS.find((d) => d.id === 'role-dev-manager');
    const soc2Tile = dm.gadgets.find(
      (g) => g.key === 'gvl-issue-list' && g.config.title === 'SOC2 Resolved Missing Peer Review',
    );
    expect(soc2Tile.config.maxResults).toBe(5);

    const slt = PRESET_DASHBOARDS.find((d) => d.id === 'role-slt');
    const blockedInitiatives = slt.gadgets.find(
      (g) => g.key === 'gvl-issue-list' && g.config.title === 'At-Risk / Blocked Initiatives',
    );
    expect(blockedInitiatives.config.maxResults).toBe(5);
  });

  it('roadmap list tile has maxResults:10 (explicit override)', () => {
    const roadmap = PRESET_DASHBOARDS.find((d) => d.id === 'roadmap');
    expect(roadmap.gadgets[0].config.maxResults).toBe(10);
  });
});

describe('PRESET_DASHBOARD_IDS', () => {
  it('is a Set', () => {
    expect(PRESET_DASHBOARD_IDS instanceof Set).toBe(true);
  });

  it('has exactly 9 entries', () => {
    expect(PRESET_DASHBOARD_IDS.size).toBe(9);
  });

  it('contains all 6 role ids plus roadmap, dora, and rice', () => {
    const expected = ['role-dev-manager', 'role-slt', 'role-pm', 'role-qa-manager', 'role-team', 'role-ccb', 'roadmap', 'dora', 'rice'];
    for (const id of expected) {
      expect(PRESET_DASHBOARD_IDS.has(id), `PRESET_DASHBOARD_IDS missing ${id}`).toBe(true);
    }
  });

  it('matches the ids in PRESET_DASHBOARDS exactly', () => {
    for (const d of PRESET_DASHBOARDS) {
      expect(PRESET_DASHBOARD_IDS.has(d.id)).toBe(true);
    }
    expect(PRESET_DASHBOARD_IDS.size).toBe(PRESET_DASHBOARDS.length);
  });
});

// ── T-044 Slice 2c: RICE dashboard ───────────────────────────────────────────

describe('rice dashboard — T-044 Slice 2c', () => {
  const rice = PRESET_DASHBOARDS.find((d) => d.id === 'rice');

  it('rice dashboard exists in PRESET_DASHBOARDS', () => {
    expect(rice).toBeDefined();
  });

  it('rice has id "rice" and preset:true', () => {
    expect(rice.id).toBe('rice');
    expect(rice.preset).toBe(true);
  });

  it('rice name is "RICE Prioritization"', () => {
    expect(rice.name).toBe('RICE Prioritization');
  });

  it('rice has exactly 1 gadget', () => {
    expect(rice.gadgets).toHaveLength(1);
  });

  it('rice gadget is gvl-issue-list with Project-ranked JQL and scoreField', () => {
    const g = rice.gadgets[0];
    expect(g.key).toBe('gvl-issue-list');
    expect(g.config.jql).toContain('project = UGVL');
    expect(g.config.jql).toContain('issuetype = Project');
    expect(g.config.jql).toContain('cf[11021]');
    expect(g.config.jql.toUpperCase()).toContain('ORDER BY');
    expect(g.config.jql.toUpperCase()).toContain('DESC');
  });

  it('rice gvl-issue-list has scoreField: "customfield_11021"', () => {
    const g = rice.gadgets[0];
    expect(g.config.scoreField).toBe('customfield_11021');
  });

  it('rice gvl-issue-list fields includes status', () => {
    const g = rice.gadgets[0];
    expect(Array.isArray(g.config.fields)).toBe(true);
    expect(g.config.fields).toContain('status');
  });

  it('rice gvl-issue-list has maxResults:15', () => {
    const g = rice.gadgets[0];
    expect(g.config.maxResults).toBe(15);
  });

  it('rice gadget has colSpan:2', () => {
    expect(rice.gadgets[0].colSpan).toBe(2);
  });

  it('rice is in PRESET_DASHBOARD_IDS (never persisted)', () => {
    expect(PRESET_DASHBOARD_IDS.has('rice')).toBe(true);
  });

  it('rice has a non-empty title mentioning RICE or score', () => {
    const g = rice.gadgets[0];
    expect(typeof g.config.title).toBe('string');
    expect(g.config.title.trim()).toBeTruthy();
    expect(g.config.title.toLowerCase()).toMatch(/rice|score/);
  });
});
