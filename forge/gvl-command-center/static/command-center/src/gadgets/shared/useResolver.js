import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Generic read-only resolver fetch for the flagship composite gadgets. Calls one named
// resolver (e.g. 'getDeliveryGadget') and exposes its full {ok:true, ...} payload as `data`.
// {ok:false} and invoke rejections both surface as a string `error`. Falsy resolverName =
// empty (no fetch). Optional `payload` is forwarded verbatim; effect re-runs when it changes.
export function useResolver(resolverName, payload) {
  const [state, setState] = useState({ loading: !!resolverName, data: null, error: null });
  const payloadKey = JSON.stringify(payload ?? null);
  useEffect(() => {
    if (!resolverName) { setState({ loading: false, data: null, error: null }); return; }
    let live = true;
    setState({ loading: true, data: null, error: null });
    invoke(resolverName, payload || undefined)
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, data: r, error: null });
        else setState({ loading: false, data: null, error: (r && r.error) || 'unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, data: null, error: e.message || 'error' }); });
    return () => { live = false; };
  }, [resolverName, payloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
