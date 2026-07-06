import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import { token } from '@atlaskit/tokens';
import { Skeleton, ErrorState, EmptyState, Lozenge } from '../../design-system';

// Scenario metadata
const SCENARIO_META = {
  S1: { label: 'Orphaned', intent: 'warning', desc: 'Unassigned + stale' },
  S2: { label: 'Closed parent', intent: 'danger', desc: 'Open child of a closed parent' },
  S3: { label: 'Aged bug', intent: 'danger', desc: 'Open bug past age threshold' },
  S4: { label: 'Stuck resolved', intent: 'warning', desc: 'Resolved but not closed' },
  S5: { label: 'Owner left', intent: 'danger', desc: 'Assignee deactivated' },
  S6: { label: 'Stale WIP', intent: 'warning', desc: 'In Progress, no activity' },
};

const RUNG_LABEL = {
  1: 'Parent owner',
  2: 'Module lead',
  3: 'Triage queue',
  4: 'Governance',
};

function useAbandonedWork() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    let live = true;
    setState({ loading: true, data: null, error: null });
    invoke('getAbandonedWork')
      .then((r) => {
        if (live) setState({ loading: false, data: r || null, error: null });
      })
      .catch((e) => {
        if (live) setState({ loading: false, data: null, error: e.message || 'error' });
      });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function OwnerCell({ derivedOwner }) {
  if (!derivedOwner || !derivedOwner.accountId) {
    return (
      <span style={{ color: token('color.text.warning'), fontSize: 12 }}>
        Unresolved — module-lead mapping not yet configured
      </span>
    );
  }
  return (
    <span style={{ fontSize: 12 }}>
      {derivedOwner.accountId}
      <span style={{ color: token('color.text.subtle'), marginLeft: 4 }}>
        ({RUNG_LABEL[derivedOwner.rung] || 'rung ?'})
      </span>
    </span>
  );
}

function ItemRow({ item }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '10px 16px',
        borderBottom: `1px solid ${token('color.border')}`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ fontSize: 13 }}>
          <span style={{ fontWeight: 600, color: token('color.link') }}>{item.key}</span>
          <span style={{ marginLeft: 8, color: token('color.text') }}>{item.summary}</span>
          {item.issuetype && (
            <span style={{ marginLeft: 8, fontSize: 11, color: token('color.text.subtle') }}>
              [{item.issuetype}]
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'wrap' }}>
          {(item.scenarios || []).map((s) => {
            const m = SCENARIO_META[s] || { label: s, intent: 'default' };
            return (
              <Lozenge key={s} intent={m.intent}>
                {m.label}
              </Lozenge>
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: token('color.text.subtle') }}>
        <span>Derived owner: <OwnerCell derivedOwner={item.derivedOwner} /></span>
        {item.module && <span>Module: {item.module}</span>}
        {item.status && <span>Status: {item.status}</span>}
        {item.updatedAge != null && <span>Updated: {item.updatedAge}d ago</span>}
      </div>
    </div>
  );
}

export function AbandonedView() {
  const { loading, data, error } = useAbandonedWork();

  const items = (data && data.items) || [];
  const degraded = !!(data && data.degraded);
  // null-honoring: totalFlagged is null when degraded (failed read), 0 for genuine all-clear.
  const totalFlagged = data ? data.totalFlagged : null;
  const generatedAt = data && data.generatedAt;
  const scenarioCounts = data && data.scenarioCounts;

  return (
    <section aria-label="Abandoned Work">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 8px' }}>
        Abandoned Work
      </h1>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), marginBottom: 20, lineHeight: 1.5 }}>
        Read-only governance report. Powered by the weekly scheduled detection executor (S1–S6).
        Routing/nudge is handled by the native SA-actored automation rule (T-018 routing phase).
        Module-lead mapping (rung 2) is a must-create dependency — configure via the platform-engineer.
      </p>

      {loading && <Skeleton height={200} />}
      {error && <ErrorState message={error} />}

      {/* Degraded banner — shown when any signal read failed during the last sweep. */}
      {data && degraded && (
        <div
          role="alert"
          style={{
            background: token('color.background.warning'),
            border: `1px solid ${token('color.border.warning')}`,
            borderRadius: 6,
            padding: '10px 16px',
            marginBottom: 16,
            fontSize: 13,
            color: token('color.text.warning'),
          }}
        >
          Detection error — the last scan partially failed. Results shown below may be stale.
          Do not treat a count of 0 as an all-clear until the next successful scan.
        </div>
      )}

      {/* Scenario summary row */}
      {data && scenarioCounts && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          {Object.entries(SCENARIO_META).map(([key, meta]) => (
            <div
              key={key}
              style={{
                background: token('elevation.surface.raised'),
                border: `1px solid ${token('color.border')}`,
                borderRadius: 8,
                padding: '8px 14px',
                textAlign: 'center',
                minWidth: 80,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 700, color: token('color.text') }}>
                {scenarioCounts[key] != null ? scenarioCounts[key] : '—'}
              </div>
              <div style={{ fontSize: 11, color: token('color.text.subtle'), marginTop: 2 }}>
                {meta.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {data && (
        <>
          {generatedAt && (
            <div style={{ fontSize: 12, color: token('color.text.subtle'), marginBottom: 12 }}>
              Last scanned: {new Date(generatedAt).toLocaleString()}
              {totalFlagged != null && ` · ${totalFlagged} flagged item${totalFlagged !== 1 ? 's' : ''}`}
              {degraded && ' (partial — some signals failed)'}
            </div>
          )}
          {!generatedAt && !degraded && (
            <div style={{ fontSize: 13, color: token('color.text.warning'), marginBottom: 12 }}>
              Detection has not yet run. Trigger the weekly sweep from the manifest scheduled trigger.
            </div>
          )}
          {!generatedAt && degraded && (
            <div style={{ fontSize: 13, color: token('color.text.warning'), marginBottom: 12 }}>
              Detection failed — no prior snapshot available. Check Forge logs for the scheduled trigger.
            </div>
          )}
          <div
            style={{
              background: token('elevation.surface.raised'),
              border: `1px solid ${token('color.border')}`,
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            {items.length === 0 ? (
              <div style={{ padding: '12px 16px' }}>
                {degraded
                  ? <EmptyState message="Detection error — results unavailable. See banner above." />
                  : <EmptyState message="No abandoned items detected." />}
              </div>
            ) : (
              items.map((item) => <ItemRow key={item.key} item={item} />)
            )}
          </div>
        </>
      )}
    </section>
  );
}
