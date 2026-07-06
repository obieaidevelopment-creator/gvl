import { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';

// Fetch a JQL-driven issue list via the getIssues resolver.
// Blank/falsy jql = no fetch. Returns {loading, issues, total, error}.
export function useIssues({ jql, fields, maxResults }) {
  const hasJql = !!(jql && String(jql).trim());
  const [state, setState] = useState({ loading: hasJql, issues: [], total: 0, error: null });

  // Composite key so the effect re-runs when any input changes.
  const key = `${jql || ''}||${maxResults}||${(fields || []).join(',')}`;

  useEffect(() => {
    if (!jql || !String(jql).trim()) {
      setState({ loading: false, issues: [], total: 0, error: null });
      return;
    }
    let live = true;
    setState({ loading: true, issues: [], total: 0, error: null });
    invoke('getIssues', { jql, fields, maxResults })
      .then((r) => {
        if (!live) return;
        if (r && r.ok) setState({ loading: false, issues: r.issues || [], total: r.total || 0, error: null });
        else setState({ loading: false, issues: [], total: 0, error: (r && r.error) || 'search failed' });
      })
      .catch((e) => { if (live) setState({ loading: false, issues: [], total: 0, error: e.message || 'error' }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
