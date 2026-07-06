import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { OperationsView } from './OperationsView';

beforeEach(() => { invoke.mockReset(); });

const MOCK_DATA = {
  boards: [
    { key: 'UGVL-1', summary: 'Project Alpha', hasBoard: true, boardId: 42 },
    { key: 'UGVL-2', summary: 'Project Beta', hasBoard: false, boardId: null },
  ],
  log: [
    { automation: 'board-create', action: 'created', target: 'board #42', ts: '2026-06-30T10:05:00Z' },
    { automation: 'board-reconcile', action: 'skipped', target: 'UGVL-3', ts: '2026-06-30T09:00:00Z' },
  ],
};

describe('OperationsView', () => {
  it('shows a loading skeleton while fetching', () => {
    invoke.mockReturnValue(new Promise(() => {})); // never resolves
    render(<OperationsView />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText(/UGVL-1/)).not.toBeInTheDocument();
  });

  it('shows error state with retry on resolver failure', async () => {
    invoke.mockResolvedValue({ error: 'network error' });
    render(<OperationsView />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('network error'));
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('renders board list with status after load', async () => {
    invoke.mockResolvedValue(MOCK_DATA);
    render(<OperationsView />);
    await waitFor(() => expect(screen.getByText(/UGVL-1/)).toBeInTheDocument());
    expect(screen.getByText(/UGVL-2/)).toBeInTheDocument();
    // Board with hasBoard=true shows board ID in Lozenge (exact text match avoids
    // collision with the activity log entry "board #42")
    expect(screen.getByText('#42')).toBeInTheDocument();
  });

  it('renders activity log entries', async () => {
    invoke.mockResolvedValue(MOCK_DATA);
    render(<OperationsView />);
    await waitFor(() => expect(screen.getByText(/board-create/i)).toBeInTheDocument());
    expect(screen.getByText(/board-reconcile/i)).toBeInTheDocument();
  });

  it('has no reconcile button — read-only per D-016 (no live Operations mutation controls)', async () => {
    invoke.mockResolvedValue(MOCK_DATA);
    render(<OperationsView />);
    await waitFor(() => expect(screen.getByText(/UGVL-1/)).toBeInTheDocument());
    // In the success state (data loaded), there are zero buttons — only the error path
    // renders a Retry button.
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // No reconcile-labeled button exists anywhere (the description may contain the word
    // "reconcile" as prose, but that is intentional — we guard specifically for a button).
    expect(screen.queryByRole('button', { name: /reconcile/i })).not.toBeInTheDocument();
  });

  it('shows empty boards state when no boards exist', async () => {
    invoke.mockResolvedValue({ boards: [], log: [] });
    render(<OperationsView />);
    await waitFor(() => expect(screen.getByText(/no project issues/i)).toBeInTheDocument());
  });
});
