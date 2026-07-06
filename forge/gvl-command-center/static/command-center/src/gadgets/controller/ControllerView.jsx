import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useGlobalFilter } from '../shared/useGlobalFilter';

// Intentionally duplicated here — the static front-end must not import the backend lib
// (src/lib/filters.js). Keep in sync with that MODULES list by hand.
const MODULES = ['CVI', 'MVL', 'PTF', 'EIA', 'VFD'];

export function ControllerView() {
  const { loading, filter } = useGlobalFilter();
  const [module, setModule] = useState(null);
  const [start, setStart]   = useState('');
  const [end, setEnd]       = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved]   = useState(false);
  const [error, setError]   = useState(null);

  // Ref that tracks any pending "saved → false" auto-clear timer so we can cancel it on
  // unmount (prevents setState-after-unmount / post-teardown window errors) and before
  // each new apply (prevents a stale timer stomping fresh state).
  const savedTimerRef = useRef(null);

  // Cancel the pending timer when the component unmounts.
  useEffect(() => () => {
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
  }, []);

  // Sync local controls from the stored filter once it loads. The date window is adopted ONLY
  // when the stored dateRange is the {start,end} object shape (T-010); a stale value left from
  // the old "last N days" number semantic is ignored (pickers stay empty) rather than crashing.
  useEffect(() => {
    if (!loading && filter) {
      setModule(filter.module || null);
      const dr = filter.dateRange;
      if (dr && typeof dr === 'object') {
        setStart(dr.start || '');
        setEnd(dr.end || '');
      } else {
        setStart('');
        setEnd('');
      }
    }
  }, [loading, filter]);

  if (loading) return <GadgetFrame loading />;

  // A date window is sent only when BOTH bounds are set. <input type="date"> emits strict
  // YYYY-MM-DD (or ''), so the UI itself cannot produce an injection-shaped bound; the registry
  // sink (registry.dateClause) and the write-path validateFilter validate again — defence in depth.
  const buildDateRange = () => (start && end ? { start, end } : null);

  const apply = () => {
    if (start && end && start > end) {
      setError('Start date must be on or before the end date.');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    invoke('setGlobalFilter', { filter: { module: module || null, dateRange: buildDateRange() } })
      .then((r) => {
        setSaving(false);
        if (r && r.ok) {
          setSaved(true);
          if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
          savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
        } else {
          setError((r && r.error) || "Couldn't apply the filter.");
        }
      })
      .catch(() => { setSaving(false); setError("Couldn't apply the filter."); });
  };

  const clear = () => {
    if (savedTimerRef.current) { clearTimeout(savedTimerRef.current); savedTimerRef.current = null; }
    setModule(null);
    setStart('');
    setEnd('');
    setSaved(false);
    setError(null);
    invoke('setGlobalFilter', { filter: { module: null, dateRange: null } })
      .catch(() => setError("Couldn't clear the filter."));
  };

  const hasFilter = !!(module || (start && end));

  return (
    <div style={{ display: 'grid', gap: 12, fontSize: 13, padding: 4 }}>
      <div style={{ fontWeight: 600, fontSize: 14 }}>Dashboard Filters</div>

      <label style={{ display: 'grid', gap: 4 }}>
        Module
        <select value={module || ''} onChange={e => setModule(e.target.value || null)}>
          <option value="">All modules</option>
          {MODULES.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>

      <div style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontWeight: 500 }}>Date range</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <label style={{ display: 'grid', gap: 2, flex: 1 }}>
            Start date
            <input type="date" value={start} max={end || undefined} onChange={e => setStart(e.target.value)} />
          </label>
          <label style={{ display: 'grid', gap: 2, flex: 1 }}>
            End date
            <input type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} />
          </label>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button onClick={apply} disabled={saving} aria-label="Apply filters">
          {saving ? 'Applying…' : saved ? 'Applied ✓' : 'Apply'}
        </button>
        {hasFilter && (
          <button onClick={clear} style={{ opacity: 0.7 }}>Clear</button>
        )}
      </div>

      {error && (
        <div role="alert" style={{ fontSize: 11, color: '#b3261e' }}>{error}</div>
      )}

      {saved && !error && (
        <div style={{ fontSize: 11, color: '#666' }}>
          Refresh the dashboard to apply the filter to the date- and module-aware metrics
          (lead time, on-time %). The other gadgets are organisation-wide and ignore it.
        </div>
      )}

      {hasFilter && !saved && !error && (
        <div style={{ fontSize: 11, color: '#666' }}>
          Active: {[module, start && end && `${start} → ${end}`].filter(Boolean).join(' · ')}
        </div>
      )}
    </div>
  );
}
