import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mockUseResolver = vi.fn();
vi.mock('../shared/useResolver', () => ({ useResolver: (...a) => mockUseResolver(...a) }));

import { AbandonedGadgetView } from './AbandonedGadgetView';

// -------- Canned data --------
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
      summary: 'Orphaned story',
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
      summary: 'Aged bug',
      scenarios: ['S3'],
      derivedOwner: { accountId: null, rung: null },
      module: null,
      issuetype: 'Bug',
      status: 'In Progress',
      updatedAge: 95,
      createdAge: 95,
    },
  ],
  totalFlagged: 2,
  scenarioCounts: { S1: 1, S2: 0, S3: 1, S4: 0, S5: 0, S6: 0 },
  generatedAt: '2026-07-03T12:00:00.000Z',
  thresholds: { s1StaleThreshold: 30, s3BugAgeThreshold: 90 },
};

beforeEach(() => {
  mockUseResolver.mockReset();
});

describe('AbandonedGadgetView', () => {
  it('shows loading while data is in-flight', () => {
    mockUseResolver.mockReturnValue({ loading: true, data: null, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows an error when the resolver errors', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: null, error: 'detection failed' });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('detection failed');
  });

  it('null-honoring: empty snapshot renders no-data message, not a fabricated count', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: EMPTY_SNAPSHOT, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/no abandoned items detected/i)).toBeInTheDocument();
    // No item rows, no count badge
    expect(screen.queryByText(/flagged item/i)).not.toBeInTheDocument();
  });

  it('renders flagged items with scenario badges and key/summary', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: SNAPSHOT_WITH_ITEMS, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText('UGVL-100')).toBeInTheDocument();
    expect(screen.getByText('Orphaned story')).toBeInTheDocument();
    expect(screen.getByText('Orphaned')).toBeInTheDocument(); // S1 badge
    expect(screen.getByText('UGVL-200')).toBeInTheDocument();
    // Item summary "Aged bug" may appear alongside the S3 badge "Aged bug" — use getAllByText
    expect(screen.getAllByText('Aged bug').length).toBeGreaterThanOrEqual(1);
  });

  it('shows total flagged count', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: SNAPSHOT_WITH_ITEMS, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/2 flagged item/i)).toBeInTheDocument();
  });

  it('shows derived owner with rung label', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: SNAPSHOT_WITH_ITEMS, error: null });
    render(<AbandonedGadgetView config={{}} />);
    // Rung 3 = Triage queue
    expect(screen.getByText(/triage queue/i)).toBeInTheDocument();
  });

  it('shows "Unresolved (must-create dependency)" when derivedOwner.accountId is null', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: SNAPSHOT_WITH_ITEMS, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/must-create dependency/i)).toBeInTheDocument();
  });

  it('shows module label for items with a module', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: SNAPSHOT_WITH_ITEMS, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/CVI/)).toBeInTheDocument();
  });

  it('shows "Detection pending" caption when generatedAt is null', () => {
    mockUseResolver.mockReturnValue({
      loading: false,
      data: { ...EMPTY_SNAPSHOT, generatedAt: null },
      error: null,
    });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/detection pending/i)).toBeInTheDocument();
  });

  it('uses custom title from config', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: EMPTY_SNAPSHOT, error: null });
    render(<AbandonedGadgetView config={{ title: 'My Governance View' }} />);
    expect(screen.getByText('My Governance View')).toBeInTheDocument();
  });

  it('calls getAbandonedWork resolver (no filter — org-wide, read-only)', () => {
    mockUseResolver.mockReturnValue({ loading: false, data: EMPTY_SNAPSHOT, error: null });
    render(<AbandonedGadgetView config={{}} />);
    expect(mockUseResolver).toHaveBeenCalledWith('getAbandonedWork');
    // No filter payload — this is an org-wide governance view, not module-scoped
  });

  // ---- Degraded-state (Blocker 1 fix) ----

  it('degraded with null totalFlagged: shows alert + "Detection failed" — never a confident 0', () => {
    mockUseResolver.mockReturnValue({
      loading: false,
      data: {
        ok: true,
        degraded: true,
        totalFlagged: null,
        items: [],
        generatedAt: null,
        thresholds: null,
        signalErrors: ['S4'],
      },
      error: null,
    });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/detection error/i);
    expect(screen.getByText(/detection failed/i)).toBeInTheDocument();
    // Must NOT render "no abandoned items detected" — that implies an all-clear.
    expect(screen.queryByText(/no abandoned items detected/i)).not.toBeInTheDocument();
  });

  it('degraded with prior data: shows alert + items from prior snapshot', () => {
    mockUseResolver.mockReturnValue({
      loading: false,
      data: {
        ok: true,
        degraded: true,
        totalFlagged: 1,
        items: [SNAPSHOT_WITH_ITEMS.items[0]],
        generatedAt: '2026-07-01T00:00:00.000Z',
        thresholds: null,
        signalErrors: ['S4'],
      },
      error: null,
    });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/detection error/i);
    expect(screen.getByText('UGVL-100')).toBeInTheDocument();
  });

  it('degraded: caption signals partial failure', () => {
    mockUseResolver.mockReturnValue({
      loading: false,
      data: {
        ok: true,
        degraded: true,
        totalFlagged: 0,
        items: [],
        generatedAt: '2026-07-01T00:00:00.000Z',
        thresholds: null,
        signalErrors: ['S4'],
      },
      error: null,
    });
    render(<AbandonedGadgetView config={{}} />);
    expect(screen.getByText(/partial.*some signals failed/i)).toBeInTheDocument();
  });
});
