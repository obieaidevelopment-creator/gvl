import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Fetch snapshot history for one registry metric via getSnapshots resolver.
// Empty series (count:0) is not an error. Falsy metricId = no fetch.
export function useSnapshots(metricId) {
  const [state, setState] = useState({ loading: !!metricId, points: [], error: null });
  useEffect(() => {
    if (!metricId) { setState({ loading: false, points: [], error: null }); return; }
    let live = true;
    setState({ loading: true, points: [], error: null });
    invoke('getSnapshots', { metricId })
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, points: r.points || [], error: null });
        else setState({ loading: false, points: [], error: (r && r.error) || 'snapshots unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, points: [], error: e.message || 'error' }); });
    return () => { live = false; };
  }, [metricId]);
  return state;
}
