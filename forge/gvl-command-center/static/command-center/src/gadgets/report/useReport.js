import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// useReport — the generic-report data hook (T-042 P1 Stage 2). Mirrors useScopedMetric's
// shape, but honours runReport's fail-closed contract: runReport ALWAYS resolves ok:true and
// carries a no-data reason in meta.error (never in ok). So a resolved object is DATA — the
// hook surfaces the envelope and lets ReportView render an honest "No data" / partial banner.
// `error` is reserved for a true transport failure (an invoke rejection).
//
// The effect keys on the QUERY-relevant slice of the reportDef only (source / measure /
// dimensions / filters / thresholds / target). Switching viz.type is a render change, not a
// re-query, so it must NOT re-invoke — ReportView renders from the live config.viz prop.
function isRunnable(reportDef) {
  return !!(
    reportDef &&
    typeof reportDef === 'object' &&
    reportDef.source && reportDef.source.type &&
    reportDef.measure && reportDef.measure.agg
  );
}

function queryKeyOf(reportDef) {
  if (!isRunnable(reportDef)) return null;
  return JSON.stringify({
    source: reportDef.source,
    measure: reportDef.measure,
    dimensions: reportDef.dimensions ?? null,
    filters: reportDef.filters ?? null,
    thresholds: reportDef.thresholds ?? null,
    target: reportDef.target ?? null,
  });
}

export function useReport(reportDef) {
  const runnable = isRunnable(reportDef);
  const [state, setState] = useState({ loading: runnable, data: null, error: null });
  const queryKey = queryKeyOf(reportDef);
  useEffect(() => {
    if (!runnable) { setState({ loading: false, data: null, error: null }); return; }
    let live = true;
    setState({ loading: true, data: null, error: null });
    invoke('runReport', { reportDef })
      .then((r) => {
        if (!live) return;
        // Any resolved object is a valid envelope (fail-closed no-data included). A falsy/
        // non-object result is a contract breach → treat as an error, never fabricate data.
        if (r && typeof r === 'object') setState({ loading: false, data: r, error: null });
        else setState({ loading: false, data: null, error: 'report unavailable' });
      })
      .catch((e) => { if (live) setState({ loading: false, data: null, error: (e && e.message) || 'error' }); });
    return () => { live = false; };
  }, [queryKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
