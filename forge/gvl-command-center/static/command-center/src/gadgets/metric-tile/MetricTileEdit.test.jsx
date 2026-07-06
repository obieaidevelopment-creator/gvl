import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

const invoke = vi.fn();
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  view: { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

import { MetricTileEdit } from './MetricTileEdit';

beforeEach(() => { invoke.mockReset(); submit.mockReset(); });

const CATALOG = [
  { id: 'ccb-open', name: 'Open CCB changes', category: 'compliance', unit: 'count', valueShape: 'scalar' },
  { id: 'aging-wip', name: 'Aging WIP', category: 'flow', unit: 'count', valueShape: 'series' },
  { id: 'soc2-coverage', name: 'SOC2 approval coverage', category: 'compliance', unit: 'percent', valueShape: 'scalar' },
  { id: 'on-time-pct', name: 'On-time delivery %', category: 'delivery', unit: 'percent', valueShape: 'scalar' },
];

const FILTERS = [
  { id: '1001', name: 'CVI open items' },
  { id: '1002', name: 'All SOC2 approvals' },
];

function mockInvoke(overrides = {}) {
  invoke.mockImplementation((fn) => {
    if (fn === 'listMetrics') return Promise.resolve(overrides.listMetrics ?? CATALOG);
    if (fn === 'listJiraFilters') return Promise.resolve(overrides.listJiraFilters ?? { ok: true, filters: FILTERS });
    if (fn === 'getMetric') return Promise.resolve(
      overrides.getMetric ?? { ok: true, id: 'ccb-open', name: 'Open CCB changes', unit: 'count', value: 3, band: 'good', valueShape: 'scalar' }
    );
    if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
    if (fn === 'getGlobalFilter') return Promise.resolve({ ok: true, filter: { module: null, dateRange: null } });
    return Promise.reject(new Error('unknown: ' + fn));
  });
}

describe('MetricTileEdit — legacy behaviors (backward-compat)', () => {
  it('lists only scalar metrics (excludes the series metric)', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => expect(screen.getByRole('option', { name: /open ccb changes/i })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: /soc2 approval coverage/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /aging wip/i })).not.toBeInTheDocument();
  });

  it('sparkline toggle is rendered and checked by default', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    const toggle = screen.getByRole('checkbox', { name: /show sparkline/i });
    expect(toggle).toBeInTheDocument();
    expect(toggle).toBeChecked();
  });

  it('button says "Save" when onSubmit is absent (live Forge path — T-040 invariant)', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await act(async () => {});
    expect(screen.getByRole('button', { name: /^save$/i })).toBeInTheDocument();
  });

  it('button says "Apply" when onSubmit is present (composer context — T-040 invariant)', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} onSubmit={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByRole('button', { name: /^apply$/i })).toBeInTheDocument();
  });
});

describe('MetricTileEdit — onSubmit contract (T-040 / T-041)', () => {
  it('onSubmit-absent path calls view.submit (not onSubmit) — byte-identical mechanism', async () => {
    // Non-negotiable guard: the live Forge config path must use view.submit when onSubmit absent.
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ metricId: 'ccb-open' }));
    await screen.findByText('3');
  });

  it('onSubmit-present emits full config with scope/thresholds/display', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg).toHaveProperty('metricId', 'ccb-open');
    expect(cfg).toHaveProperty('display');
    expect(cfg).toHaveProperty('scope');
    await screen.findByText('3');
  });

  it('unchecking sparkline toggle saves display.sparkline:false', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /show sparkline/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.display.sparkline).toBe(false);
    await screen.findByText('3');
  });
});

describe('MetricTileEdit — scope picker (T-041)', () => {
  it('shows Follow-global / Saved-filter / JQL scope mode options', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await act(async () => {});
    // The scope segment should offer at least these three modes.
    expect(screen.getByRole('radio', { name: /follow.global/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /saved.filter/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /jql/i })).toBeInTheDocument();
  });

  it('switching to Saved-filter shows a filter <select> populated from listJiraFilters', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /saved.filter/i }));
    fireEvent.click(screen.getByRole('radio', { name: /saved.filter/i }));
    await waitFor(() => expect(screen.getByRole('option', { name: /cvi open items/i })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: /all soc2 approvals/i })).toBeInTheDocument();
  });

  it('switching to JQL shows a textarea', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('radio', { name: /jql/i }));
    expect(screen.getByRole('textbox', { name: /jql/i })).toBeInTheDocument();
  });

  it('JQL scope emitted in config on submit', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /jql/i }));
    const textarea = screen.getByRole('textbox', { name: /jql/i });
    fireEvent.change(textarea, { target: { value: 'project=CVI' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.scope).toEqual({ type: 'jql', jql: 'project=CVI' });
    await screen.findByText('3');
  });

  it('saved-filter scope emitted in config on submit', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /saved.filter/i }));
    await waitFor(() => screen.getByRole('option', { name: /cvi open items/i }));
    const filterSelect = screen.getByRole('combobox', { name: /saved filter/i });
    fireEvent.change(filterSelect, { target: { value: '1001' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.scope).toEqual({ type: 'filter', filterId: '1001' });
    await screen.findByText('3');
  });
});

describe('MetricTileEdit — preview thresholds (T-041 coherence)', () => {
  it('preview MetricTileView receives thresholds when Target and Warn are both filled', async () => {
    // The live preview must forward user-entered thresholds so the band in the preview
    // reflects the config, not the registry default (same coherence requirement as Fix 1).
    mockInvoke();
    render(<MetricTileEdit config={{}} onSubmit={vi.fn()} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    const targetInput = screen.getByLabelText(/target/i);
    const warnInput = screen.getByLabelText(/warn/i);
    fireEvent.change(targetInput, { target: { value: '5' } });
    fireEvent.change(warnInput, { target: { value: '15' } });
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('getMetric', expect.objectContaining({
        thresholds: { good: 5, amber: 15 },
      }))
    );
  });

  it('preview MetricTileView does not forward thresholds when only one threshold is filled', async () => {
    // Partial thresholds (only Target or only Warn) must not be forwarded — the band math needs
    // both to make sense, and a one-sided override is confusing.
    mockInvoke();
    render(<MetricTileEdit config={{}} onSubmit={vi.fn()} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.change(screen.getByLabelText(/target/i), { target: { value: '5' } });
    // Warn left empty — thresholds must be null (not forwarded)
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument());
    const getMetricCalls = invoke.mock.calls.filter(([fn]) => fn === 'getMetric');
    const lastCall = getMetricCalls[getMetricCalls.length - 1];
    expect(lastCall[1]).not.toHaveProperty('thresholds', expect.objectContaining({ good: 5 }));
  });
});

describe('MetricTileEdit — display options (T-041)', () => {
  it('ring/stat toggle shown and stat is default', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await act(async () => {});
    expect(screen.getByRole('radio', { name: /stat/i })).toBeChecked();
    expect(screen.getByRole('radio', { name: /ring/i })).not.toBeChecked();
  });

  it('selecting ring emits display.style="ring" in config', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /ring/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.display.style).toBe('ring');
    await screen.findByText('3');
  });
});

describe('MetricTileEdit — thresholds (T-041)', () => {
  it('emits thresholds.good and thresholds.amber when both entered', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    const targetInput = screen.getByLabelText(/target/i);
    const warnInput = screen.getByLabelText(/warn/i);
    fireEvent.change(targetInput, { target: { value: '5' } });
    fireEvent.change(warnInput, { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.thresholds).toEqual({ good: 5, amber: 15 });
    await screen.findByText('3');
  });

  it('emits thresholds:null when not entered', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<MetricTileEdit config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.thresholds).toBeNull();
    await screen.findByText('3');
  });
});

describe('MetricTileEdit — date window removed (T-041 P1 G1 coherence)', () => {
  // Date-window control removed in P1: count-snapshot metrics have no date field; the control
  // was a silent no-op. P2 activates date-window in the Edit when date-dimensioned metrics
  // (lead-time/on-time) become scope-aware. View retains dormant rollingWindow plumbing.
  it('default save via view.submit emits no dateWindow key (T-040/T-041 byte-identical invariant)', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledTimes(1);
    const cfg = submit.mock.calls[0][0];
    expect(cfg).not.toHaveProperty('dateWindow');
    await screen.findByText('3');
  });
});

describe('MetricTileEdit — save disabled on incomplete scope (T-041 coherence)', () => {
  it('Save is disabled when scopeMode=filter and no filterId selected', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /saved.filter/i }));
    // filterId is '' (none selected) — Save must be disabled
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('Save is disabled when scopeMode=jql and jql is empty', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /jql/i }));
    // jql is '' (empty) — Save must be disabled
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('Save is enabled when scopeMode=jql and jql is non-empty', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /jql/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project=CVI' } });
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled();
  });

  it('Save is enabled when scopeMode=filter and a filterId is selected', async () => {
    mockInvoke();
    render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    fireEvent.click(screen.getByRole('radio', { name: /saved.filter/i }));
    await waitFor(() => screen.getByRole('option', { name: /cvi open items/i }));
    fireEvent.change(screen.getByRole('combobox', { name: /saved filter/i }), { target: { value: '1001' } });
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled();
  });
});
