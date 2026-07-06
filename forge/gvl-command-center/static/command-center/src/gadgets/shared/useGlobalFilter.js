import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Reads the dashboard-wide global filter from Forge storage (written by the Controller
// gadget). Returns {loading, filter, error}. filter shape: {module:string|null, dateRange:{start,end}|null}.
export function useGlobalFilter() {
  const [state, setState] = useState({ loading: true, filter: null, error: null });
  useEffect(() => {
    let live = true;
    invoke('getGlobalFilter')
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, filter: r.filter, error: null });
        else setState({ loading: false, filter: null, error: (r && r.error) || 'filter unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, filter: null, error: e.message || 'error' }); });
    return () => { live = false; };
  }, []);
  return state;
}
