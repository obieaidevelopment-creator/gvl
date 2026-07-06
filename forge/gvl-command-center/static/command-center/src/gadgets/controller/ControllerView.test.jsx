import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

vi.mock('../shared/useGlobalFilter', () => ({
  useGlobalFilter: vi.fn(),
}));
import { useGlobalFilter } from '../shared/useGlobalFilter';
import { ControllerView } from './ControllerView';

beforeEach(() => {
  invoke.mockReset();
  vi.mocked(useGlobalFilter).mockReturnValue({ loading: false, filter: { module: null, dateRange: null }, error: null });
});

describe('ControllerView', () => {
  it('shows loading state when useGlobalFilter is loading', () => {
    vi.mocked(useGlobalFilter).mockReturnValue({ loading: true, filter: null, error: null });
    render(<ControllerView />);
    expect(screen.queryByText('Apply')).toBeNull();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('renders heading, module select, start/end date pickers, and Apply button', () => {
    render(<ControllerView />);
    expect(screen.getByText('Dashboard Filters')).toBeInTheDocument();
    expect(screen.getByLabelText(/module/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /apply/i })).toBeInTheDocument();
  });

  it('initialises module + date pickers from the current stored {start,end} filter', async () => {
    vi.mocked(useGlobalFilter).mockReturnValue({
      loading: false,
      filter: { module: 'CVI', dateRange: { start: '2026-01-01', end: '2026-01-31' } },
      error: null,
    });
    render(<ControllerView />);
    await waitFor(() => expect(screen.getByLabelText(/module/i).value).toBe('CVI'));
    expect(screen.getByLabelText(/start date/i).value).toBe('2026-01-01');
    expect(screen.getByLabelText(/end date/i).value).toBe('2026-01-31');
  });

  it('ignores a stale numeric dateRange in storage — pickers stay empty, no crash', async () => {
    vi.mocked(useGlobalFilter).mockReturnValue({
      loading: false, filter: { module: 'CVI', dateRange: 30 }, error: null,
    });
    render(<ControllerView />);
    await waitFor(() => expect(screen.getByLabelText(/module/i).value).toBe('CVI'));
    expect(screen.getByLabelText(/start date/i).value).toBe('');
    expect(screen.getByLabelText(/end date/i).value).toBe('');
  });

  it('Apply with no dates sends dateRange:null (back-compat) alongside the module', async () => {
    invoke.mockResolvedValue({ ok: true });
    render(<ControllerView />);
    fireEvent.change(screen.getByLabelText(/module/i), { target: { value: 'MVL' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('setGlobalFilter', { filter: { module: 'MVL', dateRange: null } })
    );
  });

  it('Apply with both dates sends a {start,end} window', async () => {
    invoke.mockResolvedValue({ ok: true });
    render(<ControllerView />);
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: '2026-02-01' } });
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: '2026-02-28' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('setGlobalFilter', {
        filter: { module: null, dateRange: { start: '2026-02-01', end: '2026-02-28' } },
      })
    );
  });

  it('does not Apply and shows a hint when start is after end (no invoke)', async () => {
    render(<ControllerView />);
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: '2026-03-31' } });
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: '2026-03-01' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/on or before/i);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('after a successful Apply, the hint names the date-aware metrics and does NOT claim "all gadgets"', async () => {
    invoke.mockResolvedValue({ ok: true });
    render(<ControllerView />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(await screen.findByText(/lead time/i)).toBeInTheDocument();
    expect(screen.queryByText(/all gadgets/i)).toBeNull();
  });

  it('does not show "Applied" and surfaces the error when the resolver returns {ok:false}', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'invalid filter' });
    render(<ControllerView />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('invalid filter'));
    expect(screen.queryByText(/applied/i)).toBeNull();
  });

  it('surfaces an error (not "Applied") when the resolver rejects on Apply', async () => {
    invoke.mockRejectedValue(new Error('storage down'));
    render(<ControllerView />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t apply/i));
    expect(screen.queryByText(/applied/i)).toBeNull();
  });

  it('Clear handles a rejected setGlobalFilter without an unhandled rejection — shows an error', async () => {
    vi.mocked(useGlobalFilter).mockReturnValue({ loading: false, filter: { module: 'CVI', dateRange: null }, error: null });
    invoke.mockRejectedValue(new Error('storage down'));
    render(<ControllerView />);
    // Clear is only offered once a filter is active (initialised from the stored filter).
    const clearBtn = await screen.findByRole('button', { name: /clear/i });
    fireEvent.click(clearBtn);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t clear/i));
  });
});

// ── Timer-leak regression tests ─────────────────────────────────────────────
// These use vi.useFakeTimers() so the setTimeout inside apply() is fully
// controlled. Each test restores real timers in an afterEach to avoid
// interference with the rest of the suite.
describe('ControllerView — saved-timer determinism', () => {
  afterEach(() => vi.useRealTimers());

  it('Applied ✓ banner auto-clears after 2 s while mounted (fake timers)', async () => {
    vi.useFakeTimers();
    invoke.mockResolvedValue({ ok: true });
    render(<ControllerView />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Flush the Promise microtask → setSaved(true) runs, button reads "Applied ✓".
    await act(async () => {});
    expect(screen.getByRole('button', { name: /apply filters/i })).toHaveTextContent('Applied ✓');

    // Advance the fake clock past 2 s → setSaved(false) should run.
    act(() => { vi.advanceTimersByTime(2001); });
    expect(screen.getByRole('button', { name: /apply filters/i })).toHaveTextContent('Apply');
  });

  it('clears the saved timer on unmount — no setSaved fires after component teardown', async () => {
    vi.useFakeTimers();
    invoke.mockResolvedValue({ ok: true });
    const { unmount } = render(<ControllerView />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    // Flush Promise microtask → saved = true, timer is scheduled.
    await act(async () => {});
    expect(screen.getByRole('button', { name: /apply filters/i })).toHaveTextContent('Applied ✓');

    // Confirm the 2s auto-clear timer is actually pending before we unmount.
    expect(vi.getTimerCount()).toBe(1);

    // Unmount triggers the useEffect cleanup, which must call clearTimeout.
    unmount();

    // The cleanup useEffect must call clearTimeout on unmount. In React 18,
    // setState-after-unmount is a silent no-op (no throw, no warning), so the
    // real discriminator is the timer count: it must drop to 0 after cleanup runs.
    expect(vi.getTimerCount()).toBe(0);
  });
});
