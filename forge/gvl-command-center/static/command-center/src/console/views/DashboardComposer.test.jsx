// DashboardComposer — Step B of SP-3 / T-040 stage ②.
// Tests verify: name field, gadget picker, save→saveCustomDashboards merge, error handling,
// delete, reorder, uid-keying (corruption guard), and uid-strip (persisted shape guard).
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  router: { open: vi.fn() },
}));

// Minimal catalog for tests — a few gadgets so the picker is manageable. gvl-report is included
// so we can assert the composer resolves its Edit panel (ReportBuilder) via the REAL GADGET_EDIT_MAP.
// REPORT_PRESETS mock provides 2 presets so preset-picker tests are exercised without the full 6.
//
// vi.hoisted() is required so these consts exist when vi.mock()'s factory runs (factories are
// hoisted to the top of the file by Vitest's transformer — regular const declarations are not).
const { MOCK_PRESET_BACKLOG, MOCK_PRESET_WORKLOAD } = vi.hoisted(() => ({
  MOCK_PRESET_BACKLOG: {
    key: 'preset-backlog-priority',
    title: 'Backlog by priority',
    reportDef: {
      name: 'Backlog by priority',
      source: { type: 'jql', jql: 'project=UGVL AND status in ("To Do","On Deck")' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'priority', kind: 'field' }],
      viz: { type: 'pie' },
    },
  },
  MOCK_PRESET_WORKLOAD: {
    key: 'preset-active-workload',
    title: 'Active workload by assignee',
    reportDef: {
      name: 'Active workload by assignee',
      source: { type: 'jql', jql: 'project=UGVL AND status in ("In Progress","In Test","Failed Testing")' },
      measure: { agg: 'count' },
      dimensions: [{ field: 'assignee', kind: 'field' }],
      viz: { type: 'bar' },
    },
  },
}));
vi.mock('../gadgetCatalog', () => ({
  GADGET_CATALOG: [
    // Archived entry listed FIRST here on purpose — the sort-last test below only passes if the
    // composer actively re-sorts (rather than merely preserving mock array order).
    { key: 'gvl-flow', title: '[Archived] Flow', View: () => <div>Flow view</div>, config: {}, archived: true },
    { key: 'gvl-delivery', title: 'Delivery', View: () => <div>Delivery view</div>, config: {} },
    { key: 'gvl-quality', title: 'Quality', View: () => <div>Quality view</div>, config: { showGaps: true, gapRows: 5 } },
    { key: 'gvl-report', title: 'GVL Report', View: () => <div>Report view</div>, config: { source: { type: 'jql', jql: 'x' }, measure: { agg: 'count' } } },
  ],
  REPORT_PRESETS: [MOCK_PRESET_BACKLOG, MOCK_PRESET_WORKLOAD],
}));

// Stub GadgetPreviewCard so we get a simple "Add <title>" button (avoids IntersectionObserver noise).
vi.mock('../GadgetPreviewCard', () => ({
  GadgetPreviewCard: ({ gadget, onAdd }) => (
    <div>
      <span>{gadget.title}</span>
      {onAdd && <button type="button" onClick={onAdd}>Add {gadget.title}</button>}
    </div>
  ),
}));

// Stub the Edit components used in tests to simple stateful forms with onSubmit.
// STATEFUL: seeds local title from config.title at mount (mirrors DeliveryGadgetEdit's
// mount-only useState pattern) so that the uid-keying RED-first test can observe stale state.
vi.mock('../../gadgets/delivery/DeliveryGadgetEdit', () => ({
  DeliveryGadgetEdit: ({ config, onSubmit }) => {
    const [title, setTitle] = React.useState((config && config.title) || '');
    return (
      <div data-testid="delivery-edit">
        <span data-testid="delivery-title">{title || 'Delivery Edit'}</span>
        <input
          data-testid="delivery-title-input"
          aria-label="Delivery title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="button" onClick={() => onSubmit && onSubmit({ title })}>
          Apply delivery config
        </button>
      </div>
    );
  },
}));
vi.mock('../../gadgets/quality/QualityGadgetEdit', () => ({
  QualityGadgetEdit: ({ config, onSubmit }) => (
    <div data-testid="quality-edit">
      <span>Quality Edit</span>
    </div>
  ),
}));
vi.mock('../../gadgets/report/ReportBuilder', () => ({
  ReportBuilder: ({ config, onSubmit }) => (
    <div data-testid="report-edit">
      <span>Report Edit</span>
    </div>
  ),
}));

import { DashboardComposer } from './DashboardComposer';

const EMPTY_DASHBOARDS = [];
const EXISTING_DASH = {
  id: 'dash-existing',
  name: 'Sprint Board',
  gadgets: [{ key: 'gvl-delivery', config: { title: 'old' } }],
};

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue({ ok: true });
});

describe('DashboardComposer — name + picker', () => {
  it('renders a labeled dashboard name field', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/dashboard name/i)).toBeInTheDocument();
  });

  it('shows a card per catalog gadget in the picker', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    expect(screen.getByText('Delivery')).toBeInTheDocument();
    expect(screen.getByText('Quality')).toBeInTheDocument();
  });

  it('clicking Add adds the gadget edit panel to the list', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    expect(screen.getByTestId('delivery-edit')).toBeInTheDocument();
  });

  // RED-first (T-042 deliverable 2): the composer must resolve gvl-report → ReportBuilder via the
  // REAL GADGET_EDIT_MAP. Before the map entry exists, EditComp is undefined and GadgetRow renders
  // the "No edit panel for this gadget." fallback instead — so both assertions below fail. This is
  // the ONLY test that exercises the map entry (gadgetCatalog.test.js can't reach GADGET_EDIT_MAP).
  it('resolves ReportBuilder as the Edit panel for an added gvl-report gadget', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add gvl report/i }));
    expect(screen.getByTestId('report-edit')).toBeInTheDocument();
    expect(screen.queryByText(/no edit panel for this gadget/i)).not.toBeInTheDocument();
  });

  it('pre-fills name and gadgets when editing an existing dashboard', () => {
    render(<DashboardComposer dashboards={[EXISTING_DASH]} editTarget={EXISTING_DASH} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/dashboard name/i)).toHaveValue('Sprint Board');
    expect(screen.getByTestId('delivery-edit')).toBeInTheDocument();
  });
});

describe('DashboardComposer — archived gadgets sort last (picker)', () => {
  it('renders archived catalog gadgets after the non-archived ones, even though the mock lists the archived entry first', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    const addButtons = screen.getAllByRole('button', { name: /^Add /i });
    const titles = addButtons.map((b) => b.textContent.replace(/^Add /, ''));
    const flowIdx = titles.indexOf('[Archived] Flow');
    const deliveryIdx = titles.indexOf('Delivery');
    const qualityIdx = titles.indexOf('Quality');
    expect(flowIdx).toBeGreaterThan(-1);
    expect(flowIdx).toBeGreaterThan(deliveryIdx);
    expect(flowIdx).toBeGreaterThan(qualityIdx);
  });
});

describe('DashboardComposer — save', () => {
  it('Save button calls saveCustomDashboards with the merged list (new dashboard appended)', async () => {
    const onClose = vi.fn();
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/dashboard name/i), { target: { value: 'My Board' } });
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('saveCustomDashboards', expect.objectContaining({
        dashboards: expect.arrayContaining([
          expect.objectContaining({ name: 'My Board', gadgets: expect.any(Array) }),
        ]),
      })),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('Save merges into the full existing list (does not clobber other dashboards)', async () => {
    const other = { id: 'other', name: 'Other Board', gadgets: [] };
    const onClose = vi.fn();
    render(<DashboardComposer dashboards={[other]} editTarget={null} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/dashboard name/i), { target: { value: 'New Board' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('saveCustomDashboards', expect.objectContaining({
        dashboards: expect.arrayContaining([
          expect.objectContaining({ id: 'other' }),
          expect.objectContaining({ name: 'New Board' }),
        ]),
      })),
    );
  });

  it('ok:false → shows honest error, does NOT call onClose, does NOT say "Saved"', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'not an admin' });
    const onClose = vi.fn();
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/dashboard name/i), { target: { value: 'Bad Board' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(/not an admin/i);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/^saved$/i)).not.toBeInTheDocument();
  });

  it('Save button is disabled when name is empty', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
  });
});

describe('DashboardComposer — delete', () => {
  it('Delete button calls saveCustomDashboards without this dashboard', async () => {
    const other = { id: 'other', name: 'Other Board', gadgets: [] };
    const onClose = vi.fn();
    render(<DashboardComposer dashboards={[EXISTING_DASH, other]} editTarget={EXISTING_DASH} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /delete dashboard/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('saveCustomDashboards', {
        dashboards: [other],
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('Delete not shown when creating a new dashboard', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /delete dashboard/i })).not.toBeInTheDocument();
  });
});

describe('DashboardComposer — reorder + remove', () => {
  it('Remove button removes the gadget from the list', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    expect(screen.getByTestId('delivery-edit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    expect(screen.queryByTestId('delivery-edit')).not.toBeInTheDocument();
  });
});

// RED-first: uid-based keying prevents cross-gadget config corruption on reorder/delete.
// Without stable uid keys, React reuses the stale child instance (mount-only useState)
// and the reordered panel shows the previous occupant's local state value.
describe('DashboardComposer — uid-keying: reorder corruption guard (blocker fix)', () => {
  it('reordering two same-key gadgets swaps their displayed titles (no stale local state)', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);

    // Add first delivery gadget and set its title to "Team A"
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    const inputs = screen.getAllByTestId('delivery-title-input');
    fireEvent.change(inputs[0], { target: { value: 'Team A' } });
    fireEvent.click(screen.getAllByRole('button', { name: /apply delivery config/i })[0]);

    // Add second delivery gadget and set its title to "Team B"
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    const inputs2 = screen.getAllByTestId('delivery-title-input');
    fireEvent.change(inputs2[1], { target: { value: 'Team B' } });
    fireEvent.click(screen.getAllByRole('button', { name: /apply delivery config/i })[1]);

    // Verify initial order: Team A first, Team B second
    let titles = screen.getAllByTestId('delivery-title');
    expect(titles[0]).toHaveTextContent('Team A');
    expect(titles[1]).toHaveTextContent('Team B');

    // Move Team B up (Move up button for index 1 — the second gadget)
    const moveUpBtns = screen.getAllByRole('button', { name: /move up/i });
    fireEvent.click(moveUpBtns[1]); // index 1 is Team B's move-up button

    // After reorder: Team B should be first, Team A second.
    // Without uid keys, React reuses the component instance at position 0 whose
    // local useState was seeded with "Team A" → shows "Team A" (BUG).
    // With uid keys, the component with uid for "Team B" is now at position 0 → shows "Team B".
    titles = screen.getAllByTestId('delivery-title');
    expect(titles[0]).toHaveTextContent('Team B');
    expect(titles[1]).toHaveTextContent('Team A');
  });

  it('Save strips uid from persisted gadgets — backend shape {key,config,colSpan} unchanged', async () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/dashboard name/i), { target: { value: 'UID Test' } });
    fireEvent.click(screen.getByRole('button', { name: /add delivery/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('saveCustomDashboards', expect.anything()));
    const [, payload] = invoke.mock.calls[invoke.mock.calls.length - 1];
    const gadget = payload.dashboards[0].gadgets[0];
    expect(gadget).not.toHaveProperty('uid');
    expect(gadget).toHaveProperty('key');
    expect(gadget).toHaveProperty('config');
    expect(gadget).toHaveProperty('colSpan');
  });
});

// T-043 Slice 1 — preset picker section in the composer
// RED-first: the component doesn't yet import or render REPORT_PRESETS, so the picker
// section is absent and every assertion below fails before the implementation lands.
describe('DashboardComposer — preset picker (T-043)', () => {
  it('shows a preset section label', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    // The preset picker section should have a distinguishable heading (case-insensitive).
    expect(screen.getByText(/report presets/i)).toBeInTheDocument();
  });

  it('renders an Add button for each mocked preset', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /add backlog by priority/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add active workload by assignee/i })).toBeInTheDocument();
  });

  it('clicking a preset Add button inserts a gadget with key "gvl-report"', () => {
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add backlog by priority/i }));
    // A gvl-report edit panel should now appear in the dashboard gadgets list.
    expect(screen.getByTestId('report-edit')).toBeInTheDocument();
  });

  it('adding a preset yields key="gvl-report" and config deep-equal to the preset reportDef on save', async () => {
    const onClose = vi.fn();
    render(<DashboardComposer dashboards={EMPTY_DASHBOARDS} editTarget={null} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/dashboard name/i), { target: { value: 'Preset Board' } });
    fireEvent.click(screen.getByRole('button', { name: /add backlog by priority/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('saveCustomDashboards', expect.anything()));
    const [, payload] = invoke.mock.calls[invoke.mock.calls.length - 1];
    const gadget = payload.dashboards[0].gadgets[0];
    expect(gadget.key).toBe('gvl-report');
    expect(gadget.config).toEqual(MOCK_PRESET_BACKLOG.reportDef);
  });
});
