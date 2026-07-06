import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Fetch the full metric registry via the listMetrics resolver.
// The resolver (index.js → src/lib/registry.js listMetrics()) returns a BARE ARRAY — there
// is NO {ok, metrics} envelope. We mirror the getAutomation convention: treat the returned
// value as the payload, and only surface an error when the resolver hands back an {error}
// object (or the invoke promise rejects). Accepts an optional refreshKey to re-fetch (retry).
export function useListMetrics(refreshKey = 0) {
  const [state, setState] = useState({ loading: true, metrics: null, error: null });
  useEffect(() => {
    let live = true;
    setState({ loading: true, metrics: null, error: null });
    invoke('listMetrics')
      .then((r) => {
        if (!live) return;
        if (r && !r.error) {
          setState({ loading: false, metrics: Array.isArray(r) ? r : [], error: null });
        } else {
          setState({ loading: false, metrics: null, error: (r && r.error) || 'failed to load metrics' });
        }
      })
      .catch((e) => {
        if (live) setState({ loading: false, metrics: null, error: e.message || 'error' });
      });
    return () => { live = false; };
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
