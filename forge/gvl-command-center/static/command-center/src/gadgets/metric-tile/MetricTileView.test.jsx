import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const invoke = vi.fn();
const routerOpen = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), router: { open: (...a) => routerOpen(...a) } }));

// Dynamic mock so individual tests can override the returned module value.
const mockGlobalFilter = vi.fn();
vi.mock('../shared/useGlobalFilter', () => ({
  useGlobalFilter: () => mockGlobalFilter(),
}));

import { MetricTileView } from './MetricTileView';

beforeEach(() => {
  invoke.mockReset();
  routerOpen.mockReset();
  mockGlobalFilter.mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
});

describe('MetricTileView', () => {
  it('empty when no metricId configured', () => {
    render(<MetricTileView config={{}} />);
    expect(screen.getByText(/pick a metric/i)).toBeInTheDocument();
  });

  it('does not crash when metricId flips truthy on a mounted tile before data loads', async () => {
    invoke.mockResolvedValue({ ok: true, name: 'Open CCB changes', unit: 'count', value: 3, band: 'good', valueShape: 'scalar' });
    const { rerender } = render(<MetricTileView config={{}} />); // metricId '' → empty
    // Same mounted instance: metricId flips to a real id. The transient render has
    // loading:false + data:null (before the fetch effect runs) — must show loading, not throw.
    rerender(<MetricTileView config={{ metricId: 'ccb-open' }} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument());
  });

  it('renders the metric value, label, and a working drill link', async () => {
    invoke.mockResolvedValue({
      ok: true, id: 'ccb-open', name: 'Open CCB changes', unit: 'count',
      value: 3, band: 'good', target: null, valueShape: 'scalar',
      drilldownJql: 'project=CCB AND statusCategory != Done ORDER BY created ASC',
    });
    render(<MetricTileView config={{ metricId: 'ccb-open' }} />);
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument());
    expect(screen.getByText('Open CCB changes')).toBeInTheDocument();
    fireEvent.click(screen.getByText(/view issues/i));
    expect(routerOpen).toHaveBeenCalledWith(
      '/issues/?jql=' + encodeURIComponent('project=CCB AND statusCategory != Done ORDER BY created ASC'));
  });

  it('empty population: value null + band null renders the no-data "—" glyph, no confident number — T-027', async () => {
    // The backend now returns value:null/band:null for an empty/filtered-out population (T-027
    // false-band fix). The tile must show the em-dash no-data glyph (formatValue -> "—") and a
    // neutral intent (bandIntent(null) -> neutral) — never a confident 0 with a GREEN/RED band.
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, id: 'lead-time-median', name: 'Median lead time', unit: 'days',
        value: null, band: null, target: 21, valueShape: 'scalar',
        drilldownJql: 'project=UGVL AND resolutiondate is not EMPTY ORDER BY resolutiondate DESC',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'lead-time-median' }} />);
    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument());
    // No fabricated numeric value is shown for the empty population.
    expect(screen.queryByText('0d')).not.toBeInTheDocument();
  });

  it('shows an error when the metric is a series (should never be configured, defensive)', async () => {
    invoke.mockResolvedValue({ ok: true, id: 'aging-wip', unit: 'count', valueShape: 'series', value: [] });
    render(<MetricTileView config={{ metricId: 'aging-wip' }} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not a single value/i));
  });

  it('surfaces a fetch error', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'unknown metric: z' });
    render(<MetricTileView config={{ metricId: 'z' }} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('unknown metric: z'));
  });

  it('sparkline renders when useSnapshots returns ≥2 points', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({
        ok: true, points: [{ date: '2026-06-19', value: 80 }, { date: '2026-06-20', value: 85 }], count: 2,
      });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() => expect(screen.getByText('85%')).toBeInTheDocument());
    // TrendSparkline renders <div role="img" aria-label="...">
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('sparkline absent when snapshot points array is empty', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() => expect(screen.getByText('85%')).toBeInTheDocument());
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('config.sparkline=false suppresses sparkline even when points exist', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({
        ok: true, points: [{ date: '2026-06-19', value: 80 }, { date: '2026-06-20', value: 85 }], count: 2,
      });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct', sparkline: false }} />);
    await waitFor(() => expect(screen.getByText('85%')).toBeInTheDocument());
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('gadget seam: non-null global filter module reaches getMetric filters payload', async () => {
    // Regression guard for the prior no-op bounce: the forwarding glue
    // `(filter && filter.module) ? { module: filter.module } : undefined` must pass
    // {module} through to useMetric/invoke when filter.module is truthy.
    mockGlobalFilter.mockReturnValue({ loading: false, filter: { module: 'CVI', dateRange: null }, error: null });
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'on-time-pct', filters: { module: 'CVI' } })
    );
  });

  it('gadget seam (T-010): a global date window reaches getMetric, alongside the module', async () => {
    // The forwarding glue must additively pass the {start,end} window through — otherwise the
    // date control is a no-op (the T-001 first-bounce / D-016 false-control trap).
    mockGlobalFilter.mockReturnValue({
      loading: false,
      filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      error: null,
    });
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', {
        metricId: 'on-time-pct',
        filters: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      })
    );
  });

  it('gadget seam (T-010): a date window with no module forwards only {dateRange}', async () => {
    mockGlobalFilter.mockReturnValue({
      loading: false,
      filter: { module: null, dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      error: null,
    });
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct' }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', {
        metricId: 'on-time-pct',
        filters: { dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      })
    );
  });

  // ── T-041 P1 Task 4: scope-aware View ────────────────────────────────────────

  it('backward-compat: metricId-only config → invoke called with only {metricId} when global filter is null', async () => {
    // Non-negotiable guard: existing {metricId}-only config with null global filter must invoke
    // byte-identical to pre-T-041 behavior — no scope/thresholds/display keys injected.
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB changes', unit: 'count', value: 4, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'ccb-open' }} />);
    await waitFor(() => expect(screen.getByText('4')).toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith('getMetric', { metricId: 'ccb-open' });
  });

  it('display.style="ring" renders ProgressRing for a percent metric', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 87, band: 'amber',
        target: 90, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct', display: { style: 'ring', sparkline: false } }} />);
    await waitFor(() => expect(screen.getByRole('img')).toBeInTheDocument());
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', expect.stringContaining('87%'));
  });

  it('display.style="ring" with null value → "—" not 0% (T-027 ring null-guard)', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: null, band: null,
        valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct', display: { style: 'ring' } }} />);
    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument());
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('config.scope (filter) forwarded to getMetric invoke payload', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB', unit: 'count', value: 2, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    const scope = { type: 'filter', filterId: '1001' };
    render(<MetricTileView config={{ metricId: 'ccb-open', scope }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', expect.objectContaining({ metricId: 'ccb-open', scope }))
    );
  });

  it('config.thresholds forwarded to getMetric invoke payload when scope is set', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB', unit: 'count', value: 4, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    const scope = { type: 'jql', jql: 'project=CVI' };
    const thresholds = { good: 5, amber: 15 };
    render(<MetricTileView config={{ metricId: 'ccb-open', scope, thresholds }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', expect.objectContaining({ scope, thresholds }))
    );
  });

  it('config.display.sparkline=false suppresses sparkline even when points exist', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'On-time %', unit: 'percent', value: 85, band: 'good',
        target: 95, valueShape: 'scalar', drilldownJql: null,
      });
      if (fn === 'getSnapshots') return Promise.resolve({
        ok: true, points: [{ date: '2026-06-19', value: 80 }, { date: '2026-06-20', value: 85 }], count: 2,
      });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    render(<MetricTileView config={{ metricId: 'on-time-pct', display: { style: 'stat', sparkline: false } }} />);
    await waitFor(() => expect(screen.getByText('85%')).toBeInTheDocument());
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  // P2: dormant rollingWindow plumbing contract — view converts {days:N} to absolute ISO
  // {start,end} before forwarding to the backend. Activates in P2 when date-dimensioned
  // metrics (lead-time/on-time by resolutiondate) become scope-aware with an unambiguous
  // window field; fix the UTC off-by-a-day edge then.
  it('config.dateWindow.days forwarded to invoke as ISO {start,end} — rolling window (P2 plumbing)', async () => {
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB', unit: 'count', value: 2, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    const scope = { type: 'jql', jql: 'project=CVI' };
    render(<MetricTileView config={{ metricId: 'ccb-open', scope, dateWindow: { days: 30 } }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', expect.objectContaining({
        dateWindow: expect.objectContaining({
          start: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          end: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }),
      }))
    );
  });

  // ── T-041 P1 G1 coherence fixes ────────────────────────────────────────────

  it('config.thresholds forwarded even in Follow-global mode (no explicit scope)', async () => {
    // A Follow-global KPI with Target/Warn configured must forward thresholds so the backend
    // bands by the user config, not the registry default (T-041 P1 config-drives-data coherence).
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB', unit: 'count', value: 4, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    const thresholds = { good: 3, amber: 8 };
    render(<MetricTileView config={{ metricId: 'ccb-open', thresholds }} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', expect.objectContaining({ thresholds }))
    );
  });

  it('sparkline suppressed when explicit scope is set (global trend mismatches scoped headline)', async () => {
    // useSnapshots is keyed on metricId (global history). Under filter/jql scope the headline
    // is scoped but the sparkline is the global trend → misleading. Suppress under scope.
    invoke.mockImplementation((fn) => {
      if (fn === 'getMetric') return Promise.resolve({
        ok: true, name: 'Open CCB', unit: 'count', value: 4, band: 'good', valueShape: 'scalar',
      });
      if (fn === 'getSnapshots') return Promise.resolve({
        ok: true,
        points: [{ date: '2026-06-19', value: 3 }, { date: '2026-06-20', value: 4 }],
        count: 2,
      });
      return Promise.reject(new Error('unknown: ' + fn));
    });
    const scope = { type: 'filter', filterId: '1001' };
    render(<MetricTileView config={{ metricId: 'ccb-open', scope }} />);
    await waitFor(() => expect(screen.getByText('4')).toBeInTheDocument());
    // Sparkline must not appear even though 2+ snapshot points exist.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
