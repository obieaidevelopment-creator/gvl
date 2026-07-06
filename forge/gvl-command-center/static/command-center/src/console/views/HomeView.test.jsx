import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// HomeView is now the delivery & governance overview (was a static nav-help page). It wires
// to the registry metrics + composite resolvers via @forge/bridge invoke, so we mock those.
const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  router: { open: vi.fn() },
}));

import { HomeView } from './HomeView';

const METRICS = {
  'on-time-pct': { ok: true, value: 87, band: 'amber', unit: 'percent', target: 95 },
  'lead-time-median': { ok: true, value: 6.4, band: 'good', unit: 'days', target: 21 },
  'soc2-coverage': { ok: true, value: 100, band: 'good', unit: 'percent', target: 100 },
  'ccb-open': { ok: true, value: 4, band: 'good', unit: 'count', target: null },
};
const DELIVERY = { ok: true, onTimePct: 87, slipN: 42, onTime: 37, slipMedian: 3.2, atRisk: [] };
const THROUGHPUT = { ok: true, byYear: [{ year: '2025', created: 261, resolved: 248 }, { year: '2026', created: 143, resolved: 138 }], spByModule: [] };
const ABANDONED = {
  ok: true,
  totalFlagged: 1,
  items: [{ key: 'UGVL-2101', summary: 'Legacy CVI import shim', scenarios: ['S1'], module: 'CVI', issuetype: 'Task', status: 'To Do', updatedAge: 47 }],
};

function defaultInvoke(name, payload) {
  if (name === 'getMetric') return Promise.resolve(METRICS[payload.metricId] || { ok: false, error: 'unknown' });
  if (name === 'getDeliveryGadget') return Promise.resolve(DELIVERY);
  if (name === 'getThroughputGadget') return Promise.resolve(THROUGHPUT);
  if (name === 'getAbandonedWork') return Promise.resolve(ABANDONED);
  return Promise.resolve({ ok: false, error: 'unhandled' });
}

describe('HomeView (overview)', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(defaultInvoke);
  });

  it('renders the KPI row labels and the overview panels', () => {
    render(<HomeView />);
    expect(screen.getByText('On-time delivery')).toBeInTheDocument();
    expect(screen.getByText('Lead time · median')).toBeInTheDocument();
    expect(screen.getByText('SOC2 gate coverage')).toBeInTheDocument();
    expect(screen.getByText('Open CCB changes')).toBeInTheDocument();
    expect(screen.getByText('Delivery health')).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    // 'Throughput' is both a KPI label and a panel title
    expect(screen.getAllByText('Throughput').length).toBeGreaterThanOrEqual(1);
  });

  it('wires KPI values and the attention list to resolver data', async () => {
    render(<HomeView />);
    expect(await screen.findByText('6.4d')).toBeInTheDocument(); // lead-time metric value
    expect(screen.getByText('100%')).toBeInTheDocument(); // soc2 metric value
    expect(await screen.findByText(/Legacy CVI import shim/)).toBeInTheDocument(); // abandoned item
  });

  it('renders "—" for a null metric value instead of a fabricated number', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getMetric') return Promise.resolve({ ok: true, value: null, unit: 'percent', band: null, target: 95 });
      return defaultInvoke(name, payload);
    });
    render(<HomeView />);
    // the four metric KPIs collapse to the em-dash; no fabricated 100% / 6.4d appears
    expect((await screen.findAllByText('—')).length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
    expect(screen.queryByText('6.4d')).not.toBeInTheDocument();
  });

  it('signals a worse-than-amber band (backend "bad", not "red") as below target', async () => {
    invoke.mockImplementation((name, payload) => {
      if (name === 'getMetric' && payload.metricId === 'on-time-pct') {
        return Promise.resolve({ ok: true, value: 55, band: 'bad', unit: 'percent', target: 95 });
      }
      return defaultInvoke(name, payload);
    });
    render(<HomeView />);
    // The Delivery-health "Below target" lozenge must fire on 'bad' (not only 'amber').
    expect(await screen.findByText('Below target')).toBeInTheDocument();
  });
});
