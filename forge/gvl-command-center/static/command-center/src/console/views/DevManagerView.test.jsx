import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { intentColor } from '../../design-system';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  router: { open: vi.fn() },
}));

import { DevManagerView } from './DevManagerView';
import { computePriorWindow } from './devManagerHelpers';

// Per-module on-time-pct fixtures: CVI/EIA good, MVL/PTF amber, VFD bad -> RAG 2/2/1.
const ON_TIME_BY_MODULE = {
  CVI: { ok: true, value: 96, band: 'good', unit: 'percent', target: 95 },
  EIA: { ok: true, value: 95, band: 'good', unit: 'percent', target: 95 },
  MVL: { ok: true, value: 80, band: 'amber', unit: 'percent', target: 95 },
  PTF: { ok: true, value: 75, band: 'amber', unit: 'percent', target: 95 },
  VFD: { ok: true, value: 40, band: 'bad', unit: 'percent', target: 95 },
};

const THROUGHPUT_CURRENT = { ok: true, value: 41, band: 'good', unit: 'count', target: null };
const THROUGHPUT_PRIOR = { ok: true, value: 36, band: 'good', unit: 'count', target: null };
const CYCLE_CURRENT = { ok: true, value: 6.4, band: 'good', unit: 'days', target: 21 };
const CYCLE_PRIOR = { ok: true, value: 7.0, band: 'good', unit: 'days', target: 21 };

const ABANDONED = {
  ok: true,
  totalFlagged: 3,
  scenarioCounts: { S1: 1, S2: 0, S3: 1, S4: 0, S5: 0, S6: 1 },
  items: [
    { key: 'UGVL-1', scenarios: ['S1'], module: 'CVI' },
    { key: 'UGVL-2', scenarios: ['S3'], module: 'EIA' },
    { key: 'UGVL-3', scenarios: ['S6'], module: 'CVI' },
  ],
};

const NO_FILTER = { ok: true, filter: { module: null, dateRange: null } };
const DATE_RANGE = { start: '2026-06-22', end: '2026-07-05' };
const PRIOR_RANGE = computePriorWindow(DATE_RANGE);

function baseInvoke(name, payload) {
  if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
  if (name === 'getAbandonedWork') return Promise.resolve(ABANDONED);
  if (name === 'getMetric') {
    const { metricId, filters } = payload;
    if (metricId === 'on-time-pct') {
      const mod = filters && filters.module;
      return Promise.resolve(ON_TIME_BY_MODULE[mod] || { ok: false, error: 'unknown module' });
    }
    if (metricId === 'throughput-weekly') {
      if (filters && filters.dateRange && filters.dateRange.start === PRIOR_RANGE?.start) {
        return Promise.resolve(THROUGHPUT_PRIOR);
      }
      return Promise.resolve(THROUGHPUT_CURRENT);
    }
    if (metricId === 'lead-time-median') {
      if (filters && filters.dateRange && filters.dateRange.start === PRIOR_RANGE?.start) {
        return Promise.resolve(CYCLE_PRIOR);
      }
      return Promise.resolve(CYCLE_CURRENT);
    }
    return Promise.resolve({ ok: false, error: 'unknown metric' });
  }
  return Promise.resolve({ ok: false, error: 'unhandled' });
}

describe('DevManagerView (T-048 Slice 1 — top strip)', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(baseInvoke);
  });

  it('renders the 4 top-strip KPI labels', async () => {
    render(<DevManagerView />);
    expect(screen.getByText('Delivery health')).toBeInTheDocument();
    expect(screen.getByText('Attention needed')).toBeInTheDocument();
    expect(screen.getByText('Throughput')).toBeInTheDocument();
    expect(screen.getByText('Cycle time')).toBeInTheDocument();
  });

  it('composes Delivery health from 5 module-scoped on-time-pct calls into an On Track/At Risk/Behind RAG legend', async () => {
    render(<DevManagerView />);
    expect(await screen.findByText(/2 On Track/)).toBeInTheDocument();
    expect(screen.getByText(/2 At Risk/)).toBeInTheDocument();
    expect(screen.getByText(/1 Behind/)).toBeInTheDocument();
  });

  it('shows an honest Attention-needed caption naming the real abandoned-work signals (not the mockup\'s literal blocked/aging text)', async () => {
    render(<DevManagerView />);
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(screen.getByText(/orphaned/i)).toBeInTheDocument();
    expect(screen.getByText(/aged open bug/i)).toBeInTheDocument();
    expect(screen.queryByText(/failed QA/i)).not.toBeInTheDocument();
  });

  it('shows the cycle-time KPI with the honest created→resolved lead-time-proxy caption (Q-033b) — never "done" or "In Progress" (registry lead-time-median = created→resolutiondate; Resolved ≠ Done in this workflow)', async () => {
    render(<DevManagerView />);
    expect(await screen.findByText('6.4d')).toBeInTheDocument();
    expect(screen.getByText(/created.*resolved/i)).toBeInTheDocument();
    expect(screen.queryByText(/created.*done/i)).not.toBeInTheDocument();
    expect(screen.getByText(/lead-time proxy/i)).toBeInTheDocument();
    expect(screen.queryByText(/In Progress/i)).not.toBeInTheDocument();
  });

  it('shows the Throughput KPI value from throughput-weekly', async () => {
    render(<DevManagerView />);
    expect(await screen.findByText('41')).toBeInTheDocument();
  });

  it('renders "—" instead of a fabricated number when a metric has no data', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getMetric' && payload.metricId === 'lead-time-median') {
        return Promise.resolve({ ok: true, value: null, band: null, unit: 'days', target: 21 });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThan(0));
    expect(screen.queryByText('6.4d')).not.toBeInTheDocument();
  });

  it('collapses Delivery health to a single-module status lozenge when the global filter has a module selected', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'VFD', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    expect(await screen.findByText('Behind')).toBeInTheDocument();
    // The RAG legend row ("N On Track") must be gone, not merely the general caption phrase.
    expect(screen.queryByText(/^\d+ On Track$/)).not.toBeInTheDocument();
  });

  it('renders the single-module Behind collapse in the same danger/red severity color as the multi-module ring (not PaceStatus\' inverted warning/orange for this axis)', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'VFD', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    const behind = await screen.findByText('Behind');
    expect(behind.style.color).toBe(intentColor('danger'));
  });

  it('renders the single-module At Risk collapse in the same warning/orange severity color as the multi-module ring', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'MVL', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    const atRisk = await screen.findByText('At Risk');
    expect(atRisk.style.color).toBe(intentColor('warning'));
  });

  it('scopes Attention needed to the selected module (client-side filter over the fetched item list)', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'CVI', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    // CVI has 2 of the 3 abandoned items (UGVL-1, UGVL-3)
    expect(await screen.findByText('2')).toBeInTheDocument();
  });

  it('discloses that Throughput is org-wide (not module-scoped) in its caption, even when a module is selected', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'VFD', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    expect(await screen.findByText('41')).toBeInTheDocument();
    expect(screen.getByText(/org-wide/i)).toBeInTheDocument();
    // The caption's "org-wide" claim must match what's actually sent: throughput-weekly's
    // registry def has no moduleClause, so the call must never carry a module key (dead-passing
    // it would contradict the caption even though the backend def already ignores it).
    const throughputCall = invoke.mock.calls.find(([name, p]) => name === 'getMetric' && p.metricId === 'throughput-weekly');
    expect(throughputCall[1].filters?.module).toBeUndefined();
  });

  it('does not crash and shows an honest dash for a selected module outside the known set (guards the perModule lookup against a stale/unknown filter value)', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: 'ZZZ', dateRange: null } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    expect(await screen.findByText('Delivery health')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThan(0));
  });

  it('re-scopes Throughput/Cycle time to the selected date window and shows a vs-prior-period comparison', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getGlobalFilter') {
        return Promise.resolve({ ok: true, filter: { module: null, dateRange: DATE_RANGE } });
      }
      return baseInvoke(name, payload);
    });
    render(<DevManagerView />);
    expect(await screen.findByText('41')).toBeInTheDocument(); // current throughput
    expect(await screen.findByText('6.4d')).toBeInTheDocument(); // current cycle time
    // Both windowed KPIs render a "vs prev" comparison chip once the prior-window call resolves.
    expect(await screen.findAllByTestId('cmp-chip')).toHaveLength(2);
  });
});
