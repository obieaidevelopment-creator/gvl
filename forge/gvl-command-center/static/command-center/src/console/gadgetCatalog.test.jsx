import { describe, it, expect, vi } from 'vitest';

// The catalog module imports every real, self-fetching GadgetView; several of those transitively
// import @forge/bridge (invoke) and recharts. Nothing executes at import time, but mock the bridge
// so the import graph resolves cleanly in jsdom without a real Forge runtime.
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(() => Promise.resolve({ ok: false, error: 'mock' })),
  view: { getContext: () => Promise.resolve({}), submit: vi.fn(), close: vi.fn() },
  router: { open: vi.fn() },
}));

import { GADGET_CATALOG, REPORT_PRESETS } from './gadgetCatalog';
import { ReportView } from '../gadgets/report/ReportView';

describe('gadgetCatalog — gvl-report registration (T-042 catalog gap)', () => {
  // RED-first: before gvl-report is registered this entry is absent, so the lookup is undefined
  // and every assertion below fails. It passes only once gadgetCatalog.js maps gvl-report → ReportView.
  it('registers a gvl-report entry titled "GVL Report" bound to the real ReportView', () => {
    const entry = GADGET_CATALOG.find((g) => g.key === 'gvl-report');
    expect(entry).toBeDefined();
    expect(entry.title).toBe('GVL Report');
    expect(entry.View).toBe(ReportView);
  });

  it('gives gvl-report a runnable reportDef config (source + measure) so the preview populates', () => {
    const entry = GADGET_CATALOG.find((g) => g.key === 'gvl-report');
    // A reportDef is runnable iff it carries a source.type and a measure.agg (useReport.isRunnable).
    expect(entry.config).toBeTruthy();
    expect(entry.config.source && entry.config.source.type).toBeTruthy();
    expect(entry.config.measure && entry.config.measure.agg).toBeTruthy();
  });

  it('now registers 13 gadgets', () => {
    expect(GADGET_CATALOG).toHaveLength(13);
  });
});

// Archive-tag the 8 bespoke flagship gadgets: title carries a "[Archived] " prefix and an
// explicit archived:true field (cleaner than re-deriving from the title string downstream).
// They stay in the catalog (selectable) — only labeled + sorted last by consumers.
describe('gadgetCatalog — archive-tag the 8 bespoke flagship gadgets', () => {
  const ARCHIVED_KEYS = [
    'gvl-delivery', 'gvl-throughput', 'gvl-quality', 'gvl-hours',
    'gvl-flow', 'gvl-ccb', 'gvl-sle', 'gvl-abandoned',
  ];
  const ACTIVE_KEYS = [
    'gvl-metric-tile', 'gvl-chart', 'gvl-issue-list', 'gvl-controller', 'gvl-report',
  ];

  it('marks each of the 8 flagship gadgets archived:true with a "[Archived] " title prefix', () => {
    for (const key of ARCHIVED_KEYS) {
      const entry = GADGET_CATALOG.find((g) => g.key === key);
      expect(entry).toBeDefined();
      expect(entry.archived).toBe(true);
      expect(entry.title.startsWith('[Archived] ')).toBe(true);
    }
  });

  it('leaves the configurable/engine gadgets unarchived and unlabeled', () => {
    for (const key of ACTIVE_KEYS) {
      const entry = GADGET_CATALOG.find((g) => g.key === key);
      expect(entry).toBeDefined();
      expect(entry.archived).toBeFalsy();
      expect(entry.title.startsWith('[Archived] ')).toBe(false);
    }
  });

  it('still registers all 13 gadgets (archiving labels, does not remove)', () => {
    expect(GADGET_CATALOG).toHaveLength(13);
  });
});

// T-043 Slice 1 — REPORT_PRESETS (engine preset library)
describe('gadgetCatalog — REPORT_PRESETS (T-043 engine preset library)', () => {
  it('exports exactly 6 presets', () => {
    expect(REPORT_PRESETS).toHaveLength(6);
  });

  it('each preset has a unique key', () => {
    const keys = REPORT_PRESETS.map((p) => p.key);
    expect(new Set(keys).size).toBe(6);
  });

  it('each preset has a non-empty title string', () => {
    for (const p of REPORT_PRESETS) {
      expect(typeof p.title).toBe('string');
      expect(p.title.length).toBeGreaterThan(0);
    }
  });

  it('each preset reportDef uses source.type === "jql"', () => {
    for (const p of REPORT_PRESETS) {
      expect(p.reportDef).toBeDefined();
      expect(p.reportDef.source).toBeDefined();
      expect(p.reportDef.source.type).toBe('jql');
    }
  });

  it('each preset reportDef uses measure.agg === "count"', () => {
    for (const p of REPORT_PRESETS) {
      expect(p.reportDef.measure).toBeDefined();
      expect(p.reportDef.measure.agg).toBe('count');
    }
  });

  it('each preset reportDef has exactly one dimensions entry', () => {
    for (const p of REPORT_PRESETS) {
      expect(Array.isArray(p.reportDef.dimensions)).toBe(true);
      expect(p.reportDef.dimensions).toHaveLength(1);
    }
  });

  it('each preset reportDef viz.type is "pie" or "bar"', () => {
    const valid = new Set(['pie', 'bar']);
    for (const p of REPORT_PRESETS) {
      expect(p.reportDef.viz).toBeDefined();
      expect(valid.has(p.reportDef.viz.type)).toBe(true);
    }
  });

  it('all preset source.jql strings are literal JQL (not filterId) so they are env-portable', () => {
    // Decision F-6: literal JQL, not sandbox filter ids (11544…). Each JQL must contain at
    // least a project= or field= clause indicating it is a real JQL expression.
    for (const p of REPORT_PRESETS) {
      const jql = p.reportDef.source.jql;
      expect(typeof jql).toBe('string');
      expect(jql.length).toBeGreaterThan(0);
      // filterId-based sources would be numeric-only — a real JQL always has at least one keyword
      expect(/project=|project =|cf\[|issuetype|status/i.test(jql)).toBe(true);
    }
  });

  // T-045: CCB (project id 10333) was migrated into UGVL as "Change Request"/"Post-Mortem"
  // issue types then archived — project=CCB now returns ZERO issues (false-zero). No preset
  // may reference the archived project; the CCB-outcomes preset must read the migrated location.
  it('no preset references the archived CCB project', () => {
    for (const p of REPORT_PRESETS) {
      expect(p.reportDef.source.jql).not.toMatch(/project\s*=\s*CCB\b/i);
    }
  });

  it('preset-ccb-outcomes reads the migrated UGVL Change Request population', () => {
    const p = REPORT_PRESETS.find((x) => x.key === 'preset-ccb-outcomes');
    expect(p).toBeDefined();
    expect(p.reportDef.source.jql).toBe('project=UGVL AND issuetype="Change Request" AND status=Done');
  });
});
