import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// The catalog now mounts every real, self-fetching GadgetView (immediate-mount in jsdom, since
// IntersectionObserver is unavailable), so they all hit @forge/bridge — mock it with a benign
// {ok:false} so each gadget renders its GadgetFrame error/empty state rather than throwing.
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(() => Promise.resolve({ ok: false, error: 'mock' })),
  router: { open: vi.fn() },
  view: { getContext: () => Promise.resolve({}), submit: () => Promise.resolve(), close: () => Promise.resolve() },
}));

import { DashboardsView } from './DashboardsView';

describe('DashboardsView (live gadget gallery)', () => {
  // The first assertion in each test is async (findBy) so the mounted gadgets' pending fetches
  // settle inside act() before the test ends (no act(...) warnings).
  it('renders a preview card per manifest dashboard gadget (by title)', async () => {
    render(<DashboardsView />);
    // gvl-delivery is one of the 8 archive-tagged bespoke flagship gadgets — title carries the
    // "[Archived] " prefix (still present/selectable, just labeled).
    expect(await screen.findByText('[Archived] GVL Delivery')).toBeInTheDocument();
    expect(screen.getByText('GVL Metric Tile')).toBeInTheDocument();
    expect(screen.getByText('GVL Chart')).toBeInTheDocument();
    expect(screen.getByText('GVL Dashboard Filter')).toBeInTheDocument();
    // T-042: the generic reporting gadget is now registered in the live catalog gallery.
    expect(screen.getByText('GVL Report')).toBeInTheDocument();
  });

  it('sorts archived gadgets after non-archived ones in the gallery', async () => {
    render(<DashboardsView />);
    await screen.findByText('[Archived] GVL Delivery');
    const titles = screen.getAllByText(/^(\[Archived\] )?GVL /).map((el) => el.textContent);
    const firstArchivedIdx = titles.findIndex((t) => t.startsWith('[Archived] '));
    const lastNonArchivedIdx = titles.reduce(
      (last, t, i) => (!t.startsWith('[Archived] ') ? i : last),
      -1,
    );
    expect(firstArchivedIdx).toBeGreaterThan(-1);
    expect(firstArchivedIdx).toBeGreaterThan(lastNonArchivedIdx);
  });

  it('shows an "Add gadget → <name>" note for every gadget', async () => {
    render(<DashboardsView />);
    const notes = await screen.findAllByText(/Add gadget →/);
    expect(notes.length).toBeGreaterThanOrEqual(12);
  });

  it('keeps the jira:dashboardGadget manifest framing and the Phase 2 note', async () => {
    render(<DashboardsView />);
    expect(await screen.findByText(/jira:dashboardGadget/)).toBeInTheDocument();
    expect(screen.getByText(/Phase 2/i)).toBeInTheDocument();
  });

  it('instructs how to add a gadget via the native Jira UI', async () => {
    render(<DashboardsView />);
    // Intro copy ("click Add gadget") plus the 12 per-card notes.
    const adds = await screen.findAllByText(/Add gadget/i);
    expect(adds.length).toBeGreaterThanOrEqual(12);
  });
});
