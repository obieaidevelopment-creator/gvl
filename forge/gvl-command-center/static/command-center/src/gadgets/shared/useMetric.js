import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Fetch one registry metric via the getMetric resolver. {ok:false} and invoke
// rejections both surface as a string error. Falsy metricId = empty (no fetch).
// Optional filters param: {module:string|null, dateRange:{start,end}|null} — passed to
// the resolver so the registry can scope JQL. Effect re-runs when content changes.
export function useMetric(metricId, filters) {
  const [state, setState] = useState({ loading: !!metricId, data: null, error: null });
  const filtersKey = JSON.stringify(filters ?? null);
  useEffect(() => {
    if (!metricId) { setState({ loading: false, data: null, error: null }); return; }
    let live = true;
    setState({ loading: true, data: null, error: null });
    const payload = { metricId };
    if (filters) payload.filters = filters;
    invoke('getMetric', payload)
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, data: r, error: null });
        else setState({ loading: false, data: null, error: (r && r.error) || 'metric unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, data: null, error: e.message || 'error' }); });
    return () => { live = false; };
  }, [metricId, filtersKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
