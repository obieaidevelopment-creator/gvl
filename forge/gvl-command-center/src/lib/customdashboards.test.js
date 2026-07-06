import { describe, it, expect } from 'vitest';
import { KNOWN_GADGET_KEYS, validateCustomDashboards } from './customdashboards';

// Minimal valid dashboard for re-use across tests.
const validGadget = { key: 'gvl-delivery', config: {} };
const validDashboard = { id: 'dash-1', name: 'Sprint Board', gadgets: [validGadget] };

describe('KNOWN_GADGET_KEYS', () => {
  it('contains all 13 gvl-prefixed gadget module keys (including gvl-report)', () => {
    const expected = [
      'gvl-delivery', 'gvl-throughput', 'gvl-quality', 'gvl-hours',
      'gvl-flow', 'gvl-ccb', 'gvl-sle', 'gvl-abandoned',
      'gvl-metric-tile', 'gvl-chart', 'gvl-issue-list', 'gvl-controller',
      'gvl-report',
    ];
    for (const k of expected) {
      expect(KNOWN_GADGET_KEYS.has(k)).toBe(true);
    }
    expect(KNOWN_GADGET_KEYS.size).toBe(13);
  });

  // T-043 linchpin: admin-composed engine tiles fail validateCustomDashboards until gvl-report is
  // added to the key set. This test pins the fix so the set never regresses to 12.
  it('includes gvl-report so admin-composed engine tiles pass validation', () => {
    expect(KNOWN_GADGET_KEYS.has('gvl-report')).toBe(true);
  });
});

describe('validateCustomDashboards — happy path', () => {
  it('accepts a valid single-dashboard payload', () => {
    expect(validateCustomDashboards([validDashboard])).toEqual({ ok: true });
  });

  it('accepts an empty dashboards array (valid "all cleared" state)', () => {
    expect(validateCustomDashboards([])).toEqual({ ok: true });
  });

  it('accepts a dashboard with an empty gadgets array', () => {
    expect(validateCustomDashboards([{ id: 'x', name: 'Empty', gadgets: [] }])).toEqual({ ok: true });
  });

  it('accepts multiple dashboards with multiple gadgets', () => {
    const payload = [
      {
        id: 'dash-1', name: 'Board A',
        gadgets: [
          { key: 'gvl-delivery', config: {} },
          { key: 'gvl-metric-tile', config: { metricId: 'on-time-pct', title: 'OTP' } },
        ],
      },
      { id: 'dash-2', name: 'Board B', gadgets: [{ key: 'gvl-sle', config: { targetDays: 14, targetPct: 85 } }] },
    ];
    expect(validateCustomDashboards(payload)).toEqual({ ok: true });
  });

  it('accepts all 12 known gadget keys', () => {
    const allKeys = [...KNOWN_GADGET_KEYS];
    const payload = allKeys.map((key, i) => ({
      id: `d-${i}`, name: `Dashboard ${i}`,
      gadgets: [{ key, config: {} }],
    }));
    expect(validateCustomDashboards(payload)).toEqual({ ok: true });
  });
});

describe('validateCustomDashboards — top-level payload guard', () => {
  it('rejects non-array dashboards (null)', () => {
    const r = validateCustomDashboards(null);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/array/i);
  });

  it('rejects non-array dashboards (object)', () => {
    const r = validateCustomDashboards({});
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/array/i);
  });

  it('rejects non-array dashboards (string)', () => {
    const r = validateCustomDashboards('bad');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/array/i);
  });

  it('rejects non-array dashboards (undefined)', () => {
    const r = validateCustomDashboards(undefined);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/array/i);
  });
});

describe('validateCustomDashboards — per-dashboard validation', () => {
  it('rejects a non-object dashboard entry', () => {
    const r = validateCustomDashboards(['not-a-dashboard']);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('dashboard[0]');
  });

  it('rejects a dashboard with a missing id', () => {
    const r = validateCustomDashboards([{ name: 'No ID', gadgets: [] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('id');
  });

  it('rejects a dashboard with an empty-string id', () => {
    const r = validateCustomDashboards([{ id: '', name: 'Empty ID', gadgets: [] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('id');
  });

  it('rejects a dashboard with a whitespace-only id', () => {
    const r = validateCustomDashboards([{ id: '   ', name: 'Whitespace ID', gadgets: [] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('id');
  });

  it('rejects a dashboard with a missing name', () => {
    const r = validateCustomDashboards([{ id: 'dash-1', gadgets: [] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('name');
  });

  it('rejects a dashboard with an empty-string name', () => {
    const r = validateCustomDashboards([{ id: 'dash-1', name: '', gadgets: [] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('name');
  });

  it('rejects a dashboard with non-array gadgets', () => {
    const r = validateCustomDashboards([{ id: 'dash-1', name: 'No gadgets array', gadgets: null }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('gadgets');
  });
});

describe('validateCustomDashboards — per-gadget validation', () => {
  it('rejects a gadget that is not a plain object (string)', () => {
    const r = validateCustomDashboards([{ id: 'x', name: 'X', gadgets: ['bad'] }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('gadgets[0]');
  });

  it('rejects a gadget with an unknown key', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'gvl-unknown', config: {} }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('unknown gadget key');
    expect(r.error).toContain('gvl-unknown');
  });

  it('rejects a gadget with an injected / non-prefixed key', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'delivery', config: {} }], // missing gvl- prefix
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('unknown gadget key');
  });

  it('rejects a gadget with a null key', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: null, config: {} }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('unknown gadget key');
  });

  it('rejects a gadget with null config', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'gvl-delivery', config: null }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('config');
  });

  it('rejects a gadget with an array config', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'gvl-delivery', config: [] }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('config');
  });

  it('rejects a gadget with a string config', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'gvl-delivery', config: 'bad' }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('config');
  });

  it('rejects a gadget with a missing config', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [{ key: 'gvl-delivery' }],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('config');
  });

  it('pins the index of the bad element in the error message', () => {
    const r = validateCustomDashboards([{
      id: 'x', name: 'X',
      gadgets: [
        { key: 'gvl-delivery', config: {} },       // valid
        { key: 'gvl-bad-key', config: {} },         // invalid at [1]
      ],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('gadgets[1]');
  });
});

// ── Size-cap defense-in-depth (RED-first — caps not yet enforced) ─────────────
describe('validateCustomDashboards — size caps (defense-in-depth)', () => {
  it('rejects a payload exceeding max dashboards (> 50)', () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => ({
      id: `d-${i}`, name: `Dashboard ${i}`, gadgets: [],
    }));
    const r = validateCustomDashboards(tooMany);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too many dashboards/i);
  });

  it('accepts exactly max dashboards (50)', () => {
    const maxOk = Array.from({ length: 50 }, (_, i) => ({
      id: `d-${i}`, name: `Dashboard ${i}`, gadgets: [],
    }));
    expect(validateCustomDashboards(maxOk)).toEqual({ ok: true });
  });

  it('rejects a dashboard with too many gadgets (> 50)', () => {
    const tooManyGadgets = Array.from({ length: 51 }, () => ({
      key: 'gvl-delivery', config: {},
    }));
    const r = validateCustomDashboards([{ id: 'd1', name: 'Big', gadgets: tooManyGadgets }]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too many gadgets/i);
  });

  it('rejects a dashboard id that is too long (> 200 chars)', () => {
    const r = validateCustomDashboards([{
      id: 'x'.repeat(201), name: 'Fine', gadgets: [],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/id.*too long|too long.*id/i);
  });

  it('accepts a dashboard id of exactly 200 chars', () => {
    expect(validateCustomDashboards([{
      id: 'x'.repeat(200), name: 'Fine', gadgets: [],
    }])).toEqual({ ok: true });
  });

  it('rejects a dashboard name that is too long (> 200 chars)', () => {
    const r = validateCustomDashboards([{
      id: 'ok-id', name: 'n'.repeat(201), gadgets: [],
    }]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/name.*too long|too long.*name/i);
  });

  it('accepts a dashboard name of exactly 200 chars', () => {
    expect(validateCustomDashboards([{
      id: 'ok-id', name: 'n'.repeat(200), gadgets: [],
    }])).toEqual({ ok: true });
  });
});
