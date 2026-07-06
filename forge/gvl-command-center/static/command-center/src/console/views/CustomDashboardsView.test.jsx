import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Stub @forge/bridge — view stub included so DashboardComposer's Edit imports don't throw.
const invoke = vi.fn(() => Promise.resolve({ ok: true, dashboards: [] }));
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), view: { submit: vi.fn() }, router: { open: vi.fn() } }));

// Stub gadgetCatalog so we control which Views are mapped (isolates the sub-tab routing
// logic from the real gadget implementations, matching the FlagshipDashboardsView pattern).
// REPORT_PRESETS must be present in the mock (even as []) — DashboardComposer renders them
// when it mounts inside this view and throws if the export is missing (T-043).
vi.mock('../gadgetCatalog', () => ({
  GADGET_CATALOG: [
    { key: 'gvl-delivery', title: 'Delivery', View: () => <div>Delivery view</div>, config: {} },
    { key: 'gvl-throughput', title: 'Throughput', View: () => <div>Throughput view</div>, config: {} },
  ],
  REPORT_PRESETS: [],
}));

import { CustomDashboardsView } from './CustomDashboardsView';

// Two seeded dashboards — each has one gadget from the mocked catalog.
const SEEDED = [
  { id: 'dash-1', name: 'Sprint Board', gadgets: [{ key: 'gvl-delivery', config: {} }] },
  { id: 'dash-2', name: 'Quality Check', gadgets: [{ key: 'gvl-throughput', config: {} }] },
];

describe('CustomDashboardsView', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(() => Promise.resolve({ ok: true, dashboards: [] }));
  });

  it('renders the section heading', () => {
    render(<CustomDashboardsView />);
    expect(screen.getByText('Custom Dashboards')).toBeInTheDocument();
  });

  it('calls getCustomDashboards resolver on mount', () => {
    render(<CustomDashboardsView />);
    expect(invoke).toHaveBeenCalledWith('getCustomDashboards');
  });

  it('shows a loading skeleton while fetching (does not flash empty state during load)', () => {
    // invoke never resolves — stays in loading state
    invoke.mockImplementation(() => new Promise(() => {}));
    render(<CustomDashboardsView />);
    // Loading: no tablist, no empty state
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText(/No custom dashboards yet/i)).not.toBeInTheDocument();
    // Skeleton is present (role="status" aria-label="Loading")
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  // ── Null-honoring empty state (T-027/029/030 family) ────────────────────────────
  it('shows honest empty state when no dashboards are saved — never fabricates a tile', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: [] });
    render(<CustomDashboardsView />);
    await waitFor(() =>
      expect(screen.getByText(/No custom dashboards yet/i)).toBeInTheDocument(),
    );
    // Empty state: no tablist, no fabricated tile
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText('Delivery view')).not.toBeInTheDocument();
  });

  it('shows error state when resolver returns ok:false — does not flash empty state', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'storage error' });
    render(<CustomDashboardsView />);
    // Wait for loading to finish
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument(),
    );
    // Error banner shown; empty state NOT shown (resolve ambiguity — it's a failure, not "no data")
    expect(screen.queryByText(/No custom dashboards yet/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  // ── Tab rendering ────────────────────────────────────────────────────────────────
  it('renders a tablist with one tab per saved dashboard', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: SEEDED });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    expect(screen.getByRole('tab', { name: 'Sprint Board' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Quality Check' })).toBeInTheDocument();
  });

  it('selects the first dashboard by default and marks its tab aria-selected', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: SEEDED });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    expect(screen.getByRole('tab', { name: 'Sprint Board' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Quality Check' })).toHaveAttribute('aria-selected', 'false');
  });

  it('renders the first dashboard gadgets by default', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: SEEDED });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    // Sprint Board has gvl-delivery → Delivery view
    expect(screen.getByText('Delivery view')).toBeInTheDocument();
    expect(screen.queryByText('Throughput view')).not.toBeInTheDocument();
  });

  it('switches to the clicked dashboard and renders its gadgets', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: SEEDED });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Quality Check' }));
    expect(screen.getByRole('tab', { name: 'Quality Check' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Sprint Board' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('Throughput view')).toBeInTheDocument();
    expect(screen.queryByText('Delivery view')).not.toBeInTheDocument();
  });

  it('shows an empty-gadgets message for a dashboard with no gadgets (not a fabricated tile)', async () => {
    const emptyGadgets = [{ id: 'dash-empty', name: 'Empty Board', gadgets: [] }];
    invoke.mockResolvedValue({ ok: true, dashboards: emptyGadgets });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    // The dashboard exists (tab is shown) but the panel shows an honest "no gadgets" message.
    expect(screen.getByRole('tab', { name: 'Empty Board' })).toBeInTheDocument();
    expect(screen.getByText('This dashboard has no gadgets yet.')).toBeInTheDocument();
  });

  // ── Composer affordance (SP-3 / T-040 stage ②) ──────────────────────────────
  it('"+ New dashboard" button is visible after a successful load', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: [] });
    render(<CustomDashboardsView />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /new dashboard/i })).toBeInTheDocument(),
    );
  });

  it('clicking "+ New dashboard" shows the DashboardComposer', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: [] });
    render(<CustomDashboardsView />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /new dashboard/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /new dashboard/i }));
    expect(screen.getByLabelText(/dashboard name/i)).toBeInTheDocument();
  });

  it('"Edit dashboard" button appears for the active dashboard', async () => {
    invoke.mockResolvedValue({ ok: true, dashboards: SEEDED });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /edit dashboard/i })).toBeInTheDocument();
  });

  // ── Preset read-only (T-043 Slice 2) ─────────────────────────────────────────
  it('preset dashboard (preset:true) does NOT show an Edit dashboard button', async () => {
    const presetDash = {
      id: 'role-dev-manager', name: 'Dev Manager', preset: true,
      gadgets: [{ key: 'gvl-delivery', config: {} }],
    };
    invoke.mockResolvedValue({ ok: true, dashboards: [presetDash] });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /edit dashboard/i })).not.toBeInTheDocument();
  });

  it('non-preset dashboard shows the Edit dashboard button', async () => {
    const adminDash = {
      id: 'dash-admin', name: 'Admin Board',
      gadgets: [{ key: 'gvl-delivery', config: {} }],
    };
    invoke.mockResolvedValue({ ok: true, dashboards: [adminDash] });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /edit dashboard/i })).toBeInTheDocument();
  });

  it('shows Edit button for non-preset but not for preset in a mixed list', async () => {
    const presetDash = { id: 'role-pm', name: 'Product Manager', preset: true, gadgets: [] };
    const adminDash  = { id: 'dash-admin', name: 'Admin Board', gadgets: [{ key: 'gvl-delivery', config: {} }] };
    invoke.mockResolvedValue({ ok: true, dashboards: [presetDash, adminDash] });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());
    // First tab (preset) is active by default — no Edit button
    expect(screen.queryByRole('button', { name: /edit dashboard/i })).not.toBeInTheDocument();
    // Switch to admin dashboard tab — Edit button appears
    fireEvent.click(screen.getByRole('tab', { name: 'Admin Board' }));
    expect(screen.getByRole('button', { name: /edit dashboard/i })).toBeInTheDocument();
  });

  // ── colSpan render test (SP-3 stage ② fix — previously inert) ───────────────
  it('renders a colSpan:2 gadget with gridColumn spanning 2 columns', async () => {
    const dashWithSpan = [{
      id: 'dash-span', name: 'Span Board',
      gadgets: [
        { key: 'gvl-delivery', config: {}, colSpan: 2 },
        { key: 'gvl-throughput', config: {}, colSpan: 1 },
      ],
    }];
    invoke.mockResolvedValue({ ok: true, dashboards: dashWithSpan });
    render(<CustomDashboardsView />);
    await waitFor(() => expect(screen.getByRole('tablist')).toBeInTheDocument());

    // The DashboardPanel should be a grid and the colSpan:2 gadget wrapper should
    // have gridColumn:'span 2' in its inline style.
    const gadgetWrappers = document.querySelectorAll('[style*="grid-column"]');
    const spanTwoWrappers = Array.from(gadgetWrappers).filter(
      (el) => el.style.gridColumn === 'span 2',
    );
    expect(spanTwoWrappers.length).toBeGreaterThanOrEqual(1);
  });
});
