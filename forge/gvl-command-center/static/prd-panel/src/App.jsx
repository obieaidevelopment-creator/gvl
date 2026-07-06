import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

const box = { fontFamily: '-apple-system, system-ui, sans-serif', fontSize: 14, color: '#172B4D' };
const btn = (bg) => ({ background: bg, color: '#fff', border: 'none', borderRadius: 3, padding: '6px 12px', cursor: 'pointer', marginRight: 8 });
const tag = (bg) => ({ background: bg, color: '#fff', borderRadius: 3, padding: '2px 8px', fontSize: 12 });
const STATUS_COLOR = { Pending: '#FF8B00', Applied: '#36B37E', Error: '#FF5630', Idle: '#6B778C' };

export default function App() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [url, setUrl] = useState('');

  const load = async () => { setState(await invoke('getState')); };
  useEffect(() => { load(); }, []);

  const run = async (name, okMsg, payload) => {
    setBusy(true); setMsg('');
    try {
      const r = await invoke(name, payload);
      await load();
      if (r && r.ok === false) setMsg(`Could not complete: ${r.reason || 'unknown'}`);
      else if (r && r.result === 'error') setMsg('Could not read the PRD — check it is shared "anyone with link".');
      else if (okMsg) setMsg(okMsg);
    } catch (e) {
      setMsg(`Error: ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <div style={box}>Loading…</div>;

  const status = state.status || 'Idle';
  const staged = state.staged;

  return (
    <div style={box}>
      <div style={{ marginBottom: 10 }}>
        <strong>PRD Sync</strong>{' '}
        <span style={tag(STATUS_COLOR[status] || '#6B778C')}>{status}</span>
      </div>

      {state.appliedAt && <div style={{ marginBottom: 8, color: '#6B778C' }}>Last applied: {state.appliedAt}</div>}
      {status === 'Error' && <div style={{ marginBottom: 8, color: '#FF5630' }}>Error: {state.error}</div>}

      {state.prdUrl ? (
        <div style={{ marginBottom: 12 }}>
          <div style={{ marginBottom: 8 }}>PRD: <a href={state.prdUrl} target="_blank" rel="noreferrer">{state.prdUrl}</a></div>
          <button style={btn('#0052CC')} disabled={busy} onClick={() => run('syncNow')}>
            {busy ? 'Working…' : 'Review PRD & pull in'}
          </button>
        </div>
      ) : (
        <div style={{ marginBottom: 12 }}>
          <div style={{ marginBottom: 6 }}>Paste the PRD Google-Doc link (shared “anyone with the link”):</div>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://docs.google.com/document/d/…"
            style={{ width: '100%', padding: 6, marginBottom: 8, boxSizing: 'border-box', border: '1px solid #DFE1E6', borderRadius: 3 }}
          />
          <button style={btn('#0052CC')} disabled={busy || !url} onClick={() => run('generate', '', { url })}>
            {busy ? 'Working…' : 'Generate from PRD'}
          </button>
        </div>
      )}

      {status === 'Pending' && staged && (
        <div style={{ border: '1px solid #DFE1E6', borderRadius: 4, padding: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Proposed summary (→ Description)</div>
          <div style={{ whiteSpace: 'pre-wrap', marginBottom: 10 }}>{staged.summaryText}</div>
          {staged.goalText && (
            <>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Proposed goal (→ Goal)</div>
              <div style={{ whiteSpace: 'pre-wrap', marginBottom: 10 }}>{staged.goalText}</div>
            </>
          )}
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            Proposed acceptance criteria → Acceptance Criteria ({(staged.acItems || []).length})
          </div>
          <ul style={{ marginTop: 0 }}>
            {(staged.acItems || []).slice(0, 40).map((it, i) => <li key={i}>{it}</li>)}
          </ul>
          <div style={{ marginTop: 10 }}>
            <button style={btn('#36B37E')} disabled={busy} onClick={() => run('approve', 'Applied to the issue.')}>Approve &amp; write</button>
            <button style={btn('#6B778C')} disabled={busy} onClick={() => run('reject', 'Proposal discarded.')}>Reject</button>
          </div>
        </div>
      )}

      {msg && <div style={{ marginTop: 10, color: status === 'Error' ? '#FF5630' : '#36B37E' }}>{msg}</div>}
    </div>
  );
}
