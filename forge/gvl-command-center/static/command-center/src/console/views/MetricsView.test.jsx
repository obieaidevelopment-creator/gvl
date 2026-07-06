import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const invoke = vi.fn();
const routerOpen = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  router: { open: (...a) => routerOpen(...a) },
}));

import { MetricsView } from './MetricsView';
// CONTRACT: import the REAL registry projection that the listMetrics resolver returns
// (index.js → src/lib/registry.js listMetrics()). Pure module, no @forge deps. Using the
// real shape here is what catches resolver-contract drift (a hand-built envelope cannot).
import { listMetrics as realListMetrics } from '../../../../../src/lib/registry';

// listMetrics returns a BARE ARRAY (no {ok} envelope); getMetric returns { ok, value, band, … }.
const LIST = [
  { id: 'lead-time-median', name: 'Median lead time', description: 'Median days from created to resolved.', category: 'flow', unit: 'days', valueShape: 'scalar' },
  { id: 'on-time-pct', name: 'On-time delivery %', description: 'Share delivered on schedule.', category: 'delivery', unit: 'percent', valueShape: 'scalar' },
  { id: 'aging-wip', name: 'Aging WIP', description: 'In-progress issues bucketed by age.', category: 'flow', unit: 'count', valueShape: 'series' },
];

const LEAD_JQL = 'project=UGVL AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC';
const METRIC = {
  'lead-time-median': { ok: true, id: 'lead-time-median', name: 'Median lead time', value: 6.4, band: 'good', unit: 'days', target: 21, valueShape: 'scalar', drilldownJql: LEAD_JQL },
  'on-time-pct': { ok: true, id: 'on-time-pct', name: 'On-time delivery %', value: 87, band: 'amber', unit: 'percent', target: 95, valueShape: 'scalar', drilldownJql: 'project=UGVL AND issuetype in (Project,Epic) ORDER BY slip DESC' },
  'aging-wip': { ok: true, id: 'aging-wip', name: 'Aging WIP', value: [{ bucket: '<7d', count: 9 }], band: null, unit: 'count', valueShape: 'series', drilldownJql: 'project=UGVL AND statusCategory="In Progress"' },
};

const NO_FILTER = { ok: true, filter: { module: null, dateRange: null } };
const NO_SNAPSHOTS = (payload) => ({ ok: true, metricId: payload && payload.metricId, points: [], count: 0 });

function defaultInvoke(name, payload) {
  if (name === 'listMetrics') return Promise.resolve(LIST);
  if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
  if (name === 'getMetric') return Promise.resolve(METRIC[payload.metricId] || { ok: false, error: 'unknown' });
  if (name === 'getSnapshots') return Promise.resolve(NO_SNAPSHOTS(payload));
  return Promise.resolve({ ok: false, error: 'unhandled' });
}

beforeEach(() => {
  invoke.mockReset();
  routerOpen.mockReset();
  invoke.mockImplementation(defaultInvoke);
});

describe('MetricsView (live metric board)', () => {
  it('shows a loading skeleton while the registry list loads', () => {
    invoke.mockReset();
    invoke.mockReturnValue(new Promise(() => {})); // never resolves
    render(<MetricsView />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error state with retry when the list resolver returns an error object', async () => {
    invoke.mockReset();
    invoke.mockImplementation((name) =>
      name === 'listMetrics' ? Promise.resolve({ error: 'resolver unavailable' }) : Promise.resolve({ ok: false }),
    );
    render(<MetricsView />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('resolver unavailable'));
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('shows an empty state when the registry returns no metrics', async () => {
    invoke.mockReset();
    invoke.mockImplementation((name) =>
      name === 'listMetrics' ? Promise.resolve([]) : Promise.resolve({ ok: false }),
    );
    render(<MetricsView />);
    await waitFor(() => expect(screen.getByText(/no metrics/i)).toBeInTheDocument());
  });

  it('calls the listMetrics resolver on mount', async () => {
    render(<MetricsView />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('listMetrics'));
  });

  it('renders a banded live value tile (live value + band lozenge) per metric', async () => {
    render(<MetricsView />);
    expect(await screen.findByText('6.4d')).toBeInTheDocument(); // lead-time live value via getMetric
    expect(screen.getByText('On track')).toBeInTheDocument();    // band 'good' → success lozenge
    expect(screen.getByText('Watch')).toBeInTheDocument();       // on-time band 'amber' → warning lozenge
  });

  it('groups tiles under category subheads (and does not repeat the raw category key on each tile)', async () => {
    render(<MetricsView />);
    await screen.findByText('6.4d');
    expect(screen.getByText('Flow')).toBeInTheDocument();
    expect(screen.getByText('Delivery')).toBeInTheDocument();
    // The category is the subhead only — no redundant lowercase 'flow'/'delivery' lozenge per tile.
    expect(screen.queryByText('flow')).not.toBeInTheDocument();
    expect(screen.queryByText('delivery')).not.toBeInTheDocument();
  });

  it('renders "—" for a null metric value, never a fabricated 0', async () => {
    invoke.mockReset();
    invoke.mockImplementation((name, payload) => {
      if (name === 'listMetrics') return Promise.resolve(LIST);
      if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
      if (name === 'getSnapshots') return Promise.resolve(NO_SNAPSHOTS(payload));
      if (name === 'getMetric') {
        return Promise.resolve({ ok: true, id: payload.metricId, name: payload.metricId, value: null, band: null, unit: 'percent', target: 95, valueShape: 'scalar' });
      }
      return Promise.resolve({ ok: false });
    });
    render(<MetricsView />);
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1));
    // No confident 0 / 0% is ever synthesised from a null read.
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('suppresses the band lozenge when the value is null, even if a band is (wrongly) present', async () => {
    invoke.mockReset();
    invoke.mockImplementation((name, payload) => {
      if (name === 'listMetrics') return Promise.resolve([LIST[0]]); // lead-time only
      if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
      if (name === 'getSnapshots') return Promise.resolve(NO_SNAPSHOTS(payload));
      if (name === 'getMetric') {
        // A future/broken metric that reports a band with NO value — the tile must not band it.
        return Promise.resolve({ ok: true, id: 'lead-time-median', name: 'Median lead time', value: null, band: 'good', unit: 'days', target: 21, valueShape: 'scalar' });
      }
      return Promise.resolve({ ok: false });
    });
    render(<MetricsView />);
    expect(await screen.findByText('—')).toBeInTheDocument();       // honest no-value after the read settles
    expect(screen.queryByText('On track')).not.toBeInTheDocument(); // band 'good' suppressed (value null)
  });

  it('drills through to the metric JQL when a tile drill link is clicked', async () => {
    invoke.mockReset();
    invoke.mockImplementation((name, payload) => {
      if (name === 'listMetrics') return Promise.resolve([LIST[0]]); // lead-time only → one drill link
      if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
      if (name === 'getSnapshots') return Promise.resolve(NO_SNAPSHOTS(payload));
      if (name === 'getMetric') return Promise.resolve(METRIC['lead-time-median']);
      return Promise.resolve({ ok: false });
    });
    render(<MetricsView />);
    const link = await screen.findByRole('button', { name: /view issues/i });
    fireEvent.click(link);
    expect(routerOpen).toHaveBeenCalledWith('/issues/?jql=' + encodeURIComponent(LEAD_JQL));
  });

  // ── Resolver-contract test ────────────────────────────────────────────────
  // Exercises the ACTUAL listMetrics() projection (not a hand-built mock), with a live getMetric
  // fanned over each id. Guards against the bare-array contract drift (no `.ok` envelope) and
  // asserts real metric names render as tiles with no error state.
  it('renders tiles from the REAL listMetrics() projection', async () => {
    const real = realListMetrics();
    expect(real.length).toBeGreaterThan(0);
    invoke.mockReset();
    invoke.mockImplementation((name, payload) => {
      if (name === 'listMetrics') return Promise.resolve(real);
      if (name === 'getGlobalFilter') return Promise.resolve(NO_FILTER);
      if (name === 'getSnapshots') return Promise.resolve(NO_SNAPSHOTS(payload));
      if (name === 'getMetric') {
        const def = real.find((m) => m.id === payload.metricId);
        return Promise.resolve({
          ok: true,
          id: payload.metricId,
          name: def ? def.name : payload.metricId,
          value: 5,
          band: 'good',
          unit: def ? def.unit : 'count',
          valueShape: def ? def.valueShape : 'scalar',
          target: null,
          drilldownJql: 'project=UGVL',
        });
      }
      return Promise.resolve({ ok: false });
    });
    render(<MetricsView />);
    await waitFor(() => expect(screen.getByText(real[0].name)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
