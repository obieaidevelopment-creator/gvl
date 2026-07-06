import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mockInvoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => mockInvoke(...a) }));

import { AbandonedView } from './AbandonedView';

const EMPTY_SNAPSHOT = {
  ok: true,
  items: [],
  totalFlagged: 0,
  scenarioCounts: { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
  generatedAt: '2026-07-03T12:00:00.000Z',
  thresholds: null,
};

const SNAPSHOT_WITH_ITEMS = {
  ok: true,
  items: [
    {
      key: 'UGVL-100',
      summary: 'Orphaned story with no owner',
      scenarios: ['S1'],
      derivedOwner: { accountId: 'triage-acc', rung: 3 },
      module: 'CVI',
      issuetype: 'Story',
      status: 'To Do',
      updatedAge: 35,
      createdAge: 50,
    },
    {
      key: 'UGVL-200',
      summary: 'Aged bug with closed parent',
      scenarios: ['S2', 'S3'],
      derivedOwner: { accountId: null, rung: null },
      module: 'MVL',
      issuetype: 'Bug',
      status: 'To Do',
      updatedAge: 95,
      createdAge: 95,
    },
  ],
  totalFlagged: 2,
  scenarioCounts: { S1: 1, S2: 1, S3: 1, S4: 0, S5: 0, S6: 0 },
  generatedAt: '2026-07-03T12:00:00.000Z',
  thresholds: { s1StaleThreshold: 30 },
};

beforeEach(() => {
  mockInvoke.mockReset();
});

describe('AbandonedView (console report)', () => {
  it('shows loading state initially', () => {
    mockInvoke.mockReturnValue(new Promise(() => {}));
    render(<AbandonedView />);
    // Should show the skeleton/loading state
    expect(screen.getByLabelText('Abandoned Work')).toBeInTheDocument();
  });

  it('null-honoring: empty snapshot renders no-data message, not a fabricated item list', async () => {
    mockInvoke.mockResolvedValue(EMPTY_SNAPSHOT);
    render(<AbandonedView />);
    await waitFor(() => expect(screen.getByText(/no abandoned items detected/i)).toBeInTheDocument());
    // Verify no actual item rows are rendered (key-based items, not the summary counter)
    expect(screen.queryByText('UGVL-100')).not.toBeInTheDocument();
    expect(screen.queryByText('UGVL-200')).not.toBeInTheDocument();
  });

  it('shows error when invoke rejects', async () => {
    mockInvoke.mockRejectedValue(new Error('service unavailable'));
    render(<AbandonedView />);
    await waitFor(() => expect(screen.getByText(/service unavailable/i)).toBeInTheDocument());
  });

  it('renders items with key, summary, scenario badges', async () => {
    mockInvoke.mockResolvedValue(SNAPSHOT_WITH_ITEMS);
    render(<AbandonedView />);
    // Wait for the data to load (triage-queue text comes from UGVL-100's derived owner)
    await waitFor(() => expect(screen.getByText(/triage queue/i)).toBeInTheDocument());
    // Items are rendered: use regex to be robust against nested spans
    expect(screen.getByText(/UGVL-100/)).toBeInTheDocument();
    expect(screen.getByText(/Orphaned story with no owner/)).toBeInTheDocument();
    expect(screen.getAllByText('Orphaned').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/UGVL-200/)).toBeInTheDocument();
    expect(screen.getAllByText('Closed parent').length).toBeGreaterThanOrEqual(1); // S2 badge (also in summary tile, like Orphaned/Aged bug above)
  });

  it('shows per-scenario summary counts (S1–S6 labels all present in the summary row)', async () => {
    mockInvoke.mockResolvedValue(SNAPSHOT_WITH_ITEMS);
    render(<AbandonedView />);
    await waitFor(() => {
      // Scenario labels appear at least once (in the summary stat tiles)
      expect(screen.getAllByText('Orphaned').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Aged bug').length).toBeGreaterThanOrEqual(1);
      // S4/S5/S6 with count 0 are also in the summary
      expect(screen.getByText('Stuck resolved')).toBeInTheDocument();
      expect(screen.getByText('Owner left')).toBeInTheDocument();
      expect(screen.getByText('Stale WIP')).toBeInTheDocument();
    });
  });

  it('shows derived owner with rung label when resolved', async () => {
    mockInvoke.mockResolvedValue(SNAPSHOT_WITH_ITEMS);
    render(<AbandonedView />);
    await waitFor(() => {
      // triage-acc at rung 3
      expect(screen.getByText(/triage queue/i)).toBeInTheDocument();
    });
  });

  it('shows "module-lead mapping not yet configured" when derivedOwner.accountId is null', async () => {
    mockInvoke.mockResolvedValue(SNAPSHOT_WITH_ITEMS);
    render(<AbandonedView />);
    await waitFor(() => {
      expect(screen.getByText(/module-lead mapping not yet configured/i)).toBeInTheDocument();
    });
  });

  it('calls getAbandonedWork resolver (read-only — no write invoke)', async () => {
    mockInvoke.mockResolvedValue(EMPTY_SNAPSHOT);
    render(<AbandonedView />);
    await waitFor(() => screen.getByText(/no abandoned items/i));
    // Only getAbandonedWork was invoked — no mutation resolver was called
    expect(mockInvoke).toHaveBeenCalledWith('getAbandonedWork');
    const writeCalls = mockInvoke.mock.calls.filter(([name]) => [
      'saveFieldMapping', 'setGlobalFilter', 'saveFlowConfig', 'reconcileNow',
    ].includes(name));
    expect(writeCalls).toHaveLength(0);
  });

  it('shows "last scanned" timestamp when generatedAt is present', async () => {
    mockInvoke.mockResolvedValue(SNAPSHOT_WITH_ITEMS);
    render(<AbandonedView />);
    await waitFor(() => expect(screen.getByText(/last scanned/i)).toBeInTheDocument());
  });

  it('shows "detection has not yet run" when generatedAt is null', async () => {
    mockInvoke.mockResolvedValue({ ...EMPTY_SNAPSHOT, generatedAt: null });
    render(<AbandonedView />);
    await waitFor(() => expect(screen.getByText(/detection has not yet run/i)).toBeInTheDocument());
  });

  // ---- Degraded-state (Blocker 1 fix) ----

  it('degraded: shows alert banner — never a silent confident 0', async () => {
    mockInvoke.mockResolvedValue({
      ok: true,
      degraded: true,
      totalFlagged: null,
      items: [],
      scenarioCounts: { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, S6: 0 },
      generatedAt: null,
      thresholds: null,
      signalErrors: ['S4'],
    });
    render(<AbandonedView />);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/detection error/i);
    });
    // Must NOT say "no abandoned items detected" — that implies an all-clear.
    expect(screen.queryByText(/no abandoned items detected/i)).not.toBeInTheDocument();
  });

  it('degraded with prior data: shows items from prior snapshot + alert banner', async () => {
    mockInvoke.mockResolvedValue({
      ok: true,
      degraded: true,
      totalFlagged: 2,
      items: SNAPSHOT_WITH_ITEMS.items,
      scenarioCounts: SNAPSHOT_WITH_ITEMS.scenarioCounts,
      generatedAt: '2026-07-01T00:00:00.000Z',
      thresholds: null,
      signalErrors: ['S4'],
    });
    render(<AbandonedView />);
    await waitFor(() => {
      // Alert banner shown
      expect(screen.getByRole('alert')).toHaveTextContent(/detection error/i);
      // Prior items still rendered
      expect(screen.getByText(/UGVL-100/)).toBeInTheDocument();
    });
  });
});
