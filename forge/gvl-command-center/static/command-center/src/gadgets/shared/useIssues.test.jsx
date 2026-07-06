import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { useIssues } from './useIssues';

beforeEach(() => { invoke.mockReset(); });

const ISSUE = {
  key: 'UGVL-1', summary: 'Fix login bug',
  status: { name: 'In Progress', category: 'indeterminate' },
  assignee: 'Alice', priority: 'High', issuetype: 'Story',
};

describe('useIssues', () => {
  it('returns empty immediately when jql is blank', () => {
    const { result } = renderHook(() => useIssues({ jql: '', fields: ['summary', 'status'], maxResults: 10 }));
    expect(result.current).toEqual({ loading: false, issues: [], total: 0, error: null });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('resolves with issues and total on success', async () => {
    invoke.mockResolvedValue({ ok: true, issues: [ISSUE], total: 42 });
    const { result } = renderHook(() =>
      useIssues({ jql: 'project = UGVL', fields: ['summary', 'status', 'assignee'], maxResults: 10 })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(invoke).toHaveBeenCalledWith('getIssues', {
      jql: 'project = UGVL', fields: ['summary', 'status', 'assignee'], maxResults: 10,
    });
    expect(result.current.issues).toEqual([ISSUE]);
    expect(result.current.total).toBe(42);
    expect(result.current.error).toBeNull();
  });

  it('empty results array is not an error', async () => {
    invoke.mockResolvedValue({ ok: true, issues: [], total: 0 });
    const { result } = renderHook(() =>
      useIssues({ jql: 'project = UGVL AND status = Done', fields: ['summary'], maxResults: 10 })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.issues).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('invoke rejection surfaces as error string', async () => {
    invoke.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() =>
      useIssues({ jql: 'project = UGVL', fields: ['summary'], maxResults: 10 })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('network error');
    expect(result.current.issues).toEqual([]);
  });
});
