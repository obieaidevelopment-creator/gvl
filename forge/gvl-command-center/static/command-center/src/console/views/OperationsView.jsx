import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import { token } from '@atlaskit/tokens';
import { Skeleton, ErrorState, EmptyState, Lozenge } from '../../design-system';

// Local hook for automation data — read-only, no mutation.
function useAutomation(refreshKey) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    let live = true;
    setState({ loading: true, data: null, error: null });
    invoke('getAutomation')
      .then((r) => {
        if (!live) return;
        if (r && !r.error) {
          setState({ loading: false, data: r, error: null });
        } else {
          setState({ loading: false, data: null, error: (r && r.error) || 'failed to load automation status' });
        }
      })
      .catch((e) => {
        if (live) setState({ loading: false, data: null, error: e.message || 'error' });
      });
    return () => { live = false; };
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function BoardRow({ board }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '8px 16px',
        borderBottom: `1px solid ${token('color.border')}`,
        fontSize: 13,
      }}
    >
      <span style={{ color: token('color.text') }}>
        {board.key}
        {board.summary ? ` · ${board.summary.slice(0, 55)}` : ''}
      </span>
      <Lozenge intent={board.hasBoard ? 'success' : 'danger'}>
        {board.hasBoard ? `#${board.boardId}` : 'none'}
      </Lozenge>
    </div>
  );
}

function LogRow({ entry, index }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '8px 16px',
        borderBottom: `1px solid ${token('color.border')}`,
        fontSize: 13,
      }}
    >
      <span style={{ color: token('color.text') }}>
        {entry.automation}
        {' · '}
        <em style={{ color: token('color.text.subtle') }}>{entry.action}</em>
        {entry.target ? ` ${entry.target}` : ''}
      </span>
      <span style={{ color: token('color.text.subtle'), fontSize: 12, flexShrink: 0, marginLeft: 8 }}>
        {entry.ts ? entry.ts.slice(5, 16).replace('T', ' ') : ''}
      </span>
    </div>
  );
}

export function OperationsView() {
  const [refreshKey, setRefreshKey] = useState(0);
  const { loading, data, error } = useAutomation(refreshKey);
  const retry = () => setRefreshKey((k) => k + 1);

  const boards = data ? data.boards || [] : [];
  const log = data ? data.log || [] : [];
  const activeBoards = boards.filter((b) => b.hasBoard).length;

  return (
    <section aria-label="Operations">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 8px' }}>
        Operations
      </h1>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), marginBottom: 20, lineHeight: 1.5 }}>
        Real-time automation and board status — read-only. Board reconciliation and snapshot triggers
        run on their own schedule (hourly reconcile, daily snapshot). Manual trigger controls are
        managed in the manifest / a later phase.
      </p>

      {loading && <Skeleton height={160} />}
      {error && <ErrorState message={error} onRetry={retry} />}

      {data && (
        <>
          <h2 style={{ fontSize: 15, fontWeight: 600, color: token('color.text'), margin: '0 0 10px' }}>
            Auto Boards ({activeBoards}/{boards.length} active)
          </h2>
          <div
            style={{
              background: token('elevation.surface.raised'),
              border: `1px solid ${token('color.border')}`,
              borderRadius: 8,
              overflow: 'hidden',
              marginBottom: 24,
            }}
          >
            {boards.length === 0 ? (
              <div style={{ padding: '12px 16px' }}>
                <EmptyState message="No Project issues found." />
              </div>
            ) : (
              boards.map((b) => <BoardRow key={b.key} board={b} />)
            )}
          </div>

          <h2 style={{ fontSize: 15, fontWeight: 600, color: token('color.text'), margin: '0 0 10px' }}>
            Activity Log
          </h2>
          <div
            style={{
              background: token('elevation.surface.raised'),
              border: `1px solid ${token('color.border')}`,
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            {log.length === 0 ? (
              <div style={{ padding: '12px 16px' }}>
                <EmptyState message="No activity yet." />
              </div>
            ) : (
              log.slice(0, 20).map((e, i) => <LogRow key={i} entry={e} index={i} />)
            )}
          </div>
        </>
      )}
    </section>
  );
}
