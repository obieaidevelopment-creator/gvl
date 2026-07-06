import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';

const invoke = vi.fn();
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  view: { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

// Mock recharts (the live ReportView preview renders one for a series def).
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  BarChart: ({ children }) => <div data-testid="bar-chart">{children}</div>,
  LineChart: ({ children }) => <div data-testid="line-chart">{children}</div>,
  PieChart: ({ children }) => <div data-testid="pie-chart">{children}</div>,
  Pie: ({ children }) => <div>{children}</div>, Cell: () => null,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Legend: () => null,
  Bar: () => null, Line: () => null,
}));

import { ReportBuilder } from './ReportBuilder';
// The REAL pure reducer that consumes the builder-shaped thresholds object and bands a value
// via the registry band() (no @forge/*). Imported to prove the builder→aggregate→band path is
// live end-to-end — the dead-control fix (buildThresholds must emit a `direction`).
import { aggregate } from '../../../../../src/lib/aggregate';

beforeEach(() => { invoke.mockReset(); submit.mockReset(); });

const FILTERS = [
  { id: '1001', name: 'CVI open items' },
  { id: '1002', name: 'All SOC2 approvals' },
];
const FIELDS = [
  { id: 'story_points', name: 'Story Points', type: 'number', aggregatable: true },
  { id: 'issuetype', name: 'Issue Type', type: 'issuetype', aggregatable: false },
  { id: 'priority', name: 'Priority', type: 'priority', aggregatable: false },
];
const SCALAR_ENVELOPE = {
  ok: true, shape: 'scalar', data: { value: 7, band: null },
  meta: { count: 7, truncated: false }, viz: { type: 'kpi' },
};

function mockInvoke(overrides = {}) {
  invoke.mockImplementation((fn) => {
    if (fn === 'listJiraFilters') return Promise.resolve({ ok: true, filters: FILTERS });
    if (fn === 'listFields') return Promise.resolve(overrides.listFields ?? { ok: true, fields: FIELDS });
    if (fn === 'runReport') return Promise.resolve(overrides.runReport ?? SCALAR_ENVELOPE);
    return Promise.reject(new Error('unknown: ' + fn));
  });
}

describe('ReportBuilder — source', () => {
  it('renders the shared ScopeControl with filter/jql/project source modes', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await act(async () => {});
    expect(screen.getByRole('radio', { name: /saved filter/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^jql$/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /project/i })).toBeInTheDocument();
  });
});

describe('ReportBuilder — measure', () => {
  it('renders an aggregation select including count / sum / count distinct', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await act(async () => {});
    const agg = screen.getByRole('combobox', { name: /aggregation/i });
    expect(agg).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^count$/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /^sum$/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /distinct/i })).toBeInTheDocument();
  });

  it('count aggregation shows no measure-field picker', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await act(async () => {});
    expect(screen.queryByLabelText(/^field$/i)).not.toBeInTheDocument();
  });

  it('sum aggregation shows a numeric-only field picker from listFields', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByRole('combobox', { name: /aggregation/i }));
    fireEvent.change(screen.getByRole('combobox', { name: /aggregation/i }), { target: { value: 'sum' } });
    await waitFor(() => expect(screen.getByLabelText(/^field$/i)).toBeInTheDocument());
    // Scope to the measure Field select — the dimension "Group by" select lists all fields.
    const measureField = screen.getByLabelText(/^field$/i);
    // Numeric field present; non-numeric (issuetype/priority) excluded for sum.
    expect(within(measureField).getByRole('option', { name: /story points/i })).toBeInTheDocument();
    expect(within(measureField).queryByRole('option', { name: /issue type/i })).not.toBeInTheDocument();
  });

  it('field catalog scope-blocked → a manual field-id input fallback (Q-026)', async () => {
    mockInvoke({ listFields: { ok: false, error: 'field_catalog_scope' } });
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByRole('combobox', { name: /aggregation/i }));
    fireEvent.change(screen.getByRole('combobox', { name: /aggregation/i }), { target: { value: 'sum' } });
    await waitFor(() => expect(screen.getByLabelText(/field id/i)).toBeInTheDocument());
  });
});

describe('ReportBuilder — visualization constrained by shape', () => {
  it('scalar (no dimension) offers KPI display options, not chart types', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await act(async () => {});
    expect(screen.getByRole('radio', { name: /ring/i })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /^bar$/i })).not.toBeInTheDocument();
  });

  it('adding a dimension switches to series chart types (bar/line/pie)', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByLabelText(/group by/i));
    fireEvent.change(screen.getByLabelText(/group by/i), { target: { value: 'priority' } });
    await waitFor(() => expect(screen.getByRole('radio', { name: /^bar$/i })).toBeInTheDocument());
    expect(screen.getByRole('radio', { name: /^line$/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^pie$/i })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /ring/i })).not.toBeInTheDocument();
  });
});

describe('ReportBuilder — group by over time (T-042 P1b date dimension)', () => {
  async function timeReady(onSubmit) {
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = UGVL' } });
    fireEvent.click(screen.getByRole('radio', { name: /over time/i }));
  }

  it('Over-time mode emits a { kind:"date", bucket:"week", windows:10 } dimension + a line viz by default', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await timeReady(onSubmit);
    fireEvent.change(screen.getByLabelText(/date field/i), { target: { value: 'created' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.dimensions).toEqual([{ field: 'created', kind: 'date', bucket: 'week', windows: 10 }]);
    expect(cfg.viz.type).toBe('line');
  });

  it('bucket and window count are user-controllable (month, N=6)', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await timeReady(onSubmit);
    fireEvent.change(screen.getByLabelText(/date field/i), { target: { value: 'resolutiondate' } });
    fireEvent.click(screen.getByRole('radio', { name: /^month$/i }));
    fireEvent.change(screen.getByLabelText(/windows/i), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit.mock.calls[0][0].dimensions).toEqual([
      { field: 'resolutiondate', kind: 'date', bucket: 'month', windows: 6 },
    ]);
  });

  it('field mode is unchanged — the "Group by" field picker is only in field mode, not time mode', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByLabelText(/group by/i)); // field-mode default: the field picker
    fireEvent.click(screen.getByRole('radio', { name: /over time/i }));
    // In time mode the field-kind "Group by" picker is replaced by the "Date field" picker.
    expect(screen.queryByLabelText(/group by/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/date field/i)).toBeInTheDocument();
  });
});

describe('ReportBuilder — 2-dim matrix (T-042 P1c field×field)', () => {
  async function matrixReady(onSubmit) {
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    fireEvent.change(screen.getByLabelText(/group by/i), { target: { value: 'priority' } });
    await waitFor(() => screen.getByLabelText(/then by/i)); // 2nd picker appears once the 1st field is set
  }

  it('a 2nd "Then by" field emits a 2-entry field×field dimensions + matrix viz options (pivot default)', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await matrixReady(onSubmit);
    fireEvent.change(screen.getByLabelText(/then by/i), { target: { value: 'issuetype' } });
    // Matrix viz options replace the series bar/line/pie.
    await waitFor(() => expect(screen.getByRole('radio', { name: /pivot/i })).toBeInTheDocument());
    expect(screen.getByRole('radio', { name: /stacked/i })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /^bar$/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.dimensions).toEqual([
      { field: 'priority', kind: 'field' }, { field: 'issuetype', kind: 'field' },
    ]);
    expect(cfg.viz.type).toBe('pivot');
  });

  it('the stacked-bar viz option emits viz.type "stacked-bar"', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await matrixReady(onSubmit);
    fireEvent.change(screen.getByLabelText(/then by/i), { target: { value: 'issuetype' } });
    await waitFor(() => screen.getByRole('radio', { name: /stacked/i }));
    fireEvent.click(screen.getByRole('radio', { name: /stacked/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit.mock.calls[0][0].viz.type).toBe('stacked-bar');
  });

  it('time ↔ 2nd-dim MUTUAL EXCLUSION (the builder half of the Path-2 guard)', async () => {
    mockInvoke();
    await matrixReady(vi.fn());
    // No 2nd dim yet → "Over time" is enabled.
    expect(screen.getByRole('radio', { name: /over time/i })).not.toBeDisabled();
    // Set a 2nd dim → "Over time" is disabled (can't combine a 2nd field dim with a time dim).
    fireEvent.change(screen.getByLabelText(/then by/i), { target: { value: 'issuetype' } });
    expect(screen.getByRole('radio', { name: /over time/i })).toBeDisabled();
    // Clear it → "Over time" re-enables; switching to time mode removes the 2nd-dim picker entirely.
    fireEvent.change(screen.getByLabelText(/then by/i), { target: { value: '' } });
    expect(screen.getByRole('radio', { name: /over time/i })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /over time/i }));
    expect(screen.queryByLabelText(/then by/i)).not.toBeInTheDocument();
  });
});

describe('ReportBuilder — ring is gated behind a target (honest-ring fix)', () => {
  async function runnableScalar(onSubmit) {
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
  }

  it('no target → Ring is disabled with a hint, and the emitted viz falls back to stat', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await runnableScalar(onSubmit);
    const ring = screen.getByRole('radio', { name: /ring/i });
    expect(ring).toBeDisabled();
    expect(screen.getByText(/ring needs a target/i)).toBeInTheDocument();
    fireEvent.click(ring); // attempt to select the targetless ring anyway
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit.mock.calls[0][0].viz).toEqual({ type: 'kpi', options: { display: 'stat' } });
  });

  it('with a target set → Ring becomes selectable and the emitted viz is a ring', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    await runnableScalar(onSubmit);
    fireEvent.change(screen.getByLabelText(/target line/i), { target: { value: '200' } });
    const ring = screen.getByRole('radio', { name: /ring/i });
    expect(ring).not.toBeDisabled();
    fireEvent.click(ring);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.viz).toEqual({ type: 'kpi', options: { display: 'ring' } });
    expect(cfg.target).toBe(200);
  });
});

describe('ReportBuilder — save (T-040 onSubmit invariant)', () => {
  it('onSubmit-present emits a full scalar reportDef', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.source).toEqual({ type: 'jql', jql: 'project = CVI' });
    expect(cfg.measure).toEqual({ agg: 'count' });
    expect(cfg.dimensions).toEqual([]);
    expect(cfg.viz.type).toBe('kpi');
  });

  it('onSubmit-absent calls view.submit (byte-identical live Forge path)', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ measure: { agg: 'count' } }));
  });

  it('series save emits the dimension and a chart viz type', async () => {
    mockInvoke();
    const onSubmit = vi.fn();
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    fireEvent.change(screen.getByLabelText(/group by/i), { target: { value: 'priority' } });
    await waitFor(() => screen.getByRole('radio', { name: /^line$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^line$/i }));
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    const cfg = onSubmit.mock.calls[0][0];
    expect(cfg.dimensions).toEqual([{ field: 'priority', kind: 'field' }]);
    expect(cfg.viz.type).toBe('line');
  });

  it('Save is disabled until the source is complete', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    // JQL empty → disabled.
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    expect(screen.getByRole('button', { name: /^save$/i })).not.toBeDisabled();
  });
});

describe('ReportBuilder — colour thresholds drive a live band (dead-control fix)', () => {
  // Drive the builder to emit a scalar reportDef carrying the given Target/Warn thresholds,
  // then return the emitted thresholds object (what buildThresholds actually produces).
  async function emitThresholds(good, warn) {
    const onSubmit = vi.fn();
    render(<ReportBuilder config={{}} onSubmit={onSubmit} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    // "Target" (thresh-good), "Warn" (thresh-amber), "Target line" (target) all coexist — anchor.
    fireEvent.change(screen.getByLabelText('Target', { exact: true }), { target: { value: String(good) } });
    fireEvent.change(screen.getByLabelText(/^warn$/i), { target: { value: String(warn) } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    return onSubmit.mock.calls[0][0].thresholds;
  }
  // Band a scalar value by running the builder-emitted thresholds through the REAL aggregate.
  const bandVia = (t, v) => aggregate([{ fields: { sp: v } }], { agg: 'sum', field: 'sp' }, [], t).data.band;

  it('higher-is-better thresholds (Target>=Warn) produce a correct NON-NULL band via aggregate', async () => {
    mockInvoke();
    const t = await emitThresholds(90, 70); // 90 >= 70 → direction 'higher'
    expect(bandVia(t, 95)).toBe('good');
    expect(bandVia(t, 80)).toBe('amber');
    expect(bandVia(t, 60)).toBe('bad');
  });

  it('lower-is-better thresholds (Target<Warn) produce a correct NON-NULL band via aggregate', async () => {
    mockInvoke();
    const t = await emitThresholds(5, 15); // 5 < 15 → direction 'lower'
    expect(bandVia(t, 3)).toBe('good');
    expect(bandVia(t, 10)).toBe('amber');
    expect(bandVia(t, 20)).toBe('bad');
  });
});

describe('ReportBuilder — live preview', () => {
  it('renders a live ReportView preview that invokes runReport once the def is runnable', async () => {
    mockInvoke();
    render(<ReportBuilder config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^jql$/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project = CVI' } });
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('runReport', expect.objectContaining({
        reportDef: expect.objectContaining({ source: { type: 'jql', jql: 'project = CVI' } }),
      }))
    );
    expect(screen.getByText(/preview/i)).toBeInTheDocument();
  });
});
