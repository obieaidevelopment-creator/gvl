import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Scope-aware metric hook. Mirrors useMetric but accepts a richer opts object that covers both
// the legacy global-filter path (opts.filters) and the new T-041 scoped path
// (opts.scope / opts.dateWindow / opts.thresholds). Only truthy keys are included in the payload,
// so opts = { filters: { module:'CVI' } } produces the same invoke as the old useMetric call.
//
// opts: {
//   scope?:     { type: 'global'|'default'|'filter'|'jql', filterId?, jql? }
//   dateWindow?: { start: string, end: string, field?: string }  (ISO dates, computed by caller)
//   thresholds?: { good: number, amber: number }                 (band recolor; backend owns it)
//   filters?:   { module?: string, dateRange?: {start,end} }     (legacy global-filter path)
// }
//
// Falsy metricId = empty (no fetch). Effect re-runs when metricId or opts change.
export function useScopedMetric(metricId, opts) {
  const [state, setState] = useState({ loading: !!metricId, data: null, error: null });
  const optsKey = JSON.stringify(opts ?? null);
  useEffect(() => {
    if (!metricId) { setState({ loading: false, data: null, error: null }); return; }
    let live = true;
    setState({ loading: true, data: null, error: null });
    const payload = { metricId };
    if (opts) {
      if (opts.scope) payload.scope = opts.scope;
      if (opts.dateWindow) payload.dateWindow = opts.dateWindow;
      if (opts.thresholds) payload.thresholds = opts.thresholds;
      if (opts.filters) payload.filters = opts.filters;
    }
    invoke('getMetric', payload)
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, data: r, error: null });
        else setState({ loading: false, data: null, error: (r && r.error) || 'metric unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, data: null, error: e.message || 'error' }); });
    return () => { live = false; };
  }, [metricId, optsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
