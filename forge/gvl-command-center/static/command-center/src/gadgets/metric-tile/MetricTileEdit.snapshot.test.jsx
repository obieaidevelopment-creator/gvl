import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

// GATE-CRITICAL characterization snapshot (T-042 P1 Stage 2). Captured on the ORIGINAL,
// pre-extraction MetricTileEdit so that pulling the Scope control into a shared
// <ScopeControl> is PROVEN behavior-preserving: the metric-tile Edit DOM (radios, filter
// select, jql textarea, ids/names/labels/styles) must stay byte-identical across the refactor.
// Behavior tests assert roles/names; this locks the actual rendered DOM per scope mode.
const invoke = vi.fn();
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  view: { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

import { MetricTileEdit } from './MetricTileEdit';

beforeEach(() => { invoke.mockReset(); submit.mockReset(); });

const CATALOG = [
  { id: 'ccb-open', name: 'Open CCB changes', category: 'compliance', unit: 'count', valueShape: 'scalar' },
  { id: 'on-time-pct', name: 'On-time delivery %', category: 'delivery', unit: 'percent', valueShape: 'scalar' },
];
const FILTERS = [
  { id: '1001', name: 'CVI open items' },
  { id: '1002', name: 'All SOC2 approvals' },
];

function mockInvoke() {
  invoke.mockImplementation((fn) => {
    if (fn === 'listMetrics') return Promise.resolve(CATALOG);
    if (fn === 'listJiraFilters') return Promise.resolve({ ok: true, filters: FILTERS });
    if (fn === 'getSnapshots') return Promise.resolve({ ok: true, points: [], count: 0 });
    if (fn === 'getGlobalFilter') return Promise.resolve({ ok: true, filter: { module: null, dateRange: null } });
    return Promise.reject(new Error('unknown: ' + fn));
  });
}

// The scope block lives inside the Edit; isolate it so a divergence points at the extraction.
function scopeHtml(container) {
  // The Scope section is the <div> whose first child is the "Scope" sectionLabel.
  const labels = [...container.querySelectorAll('div')].filter((d) => d.textContent === 'Scope' && d.children.length === 0);
  return labels.length ? labels[0].parentElement.outerHTML : '(scope block not found)';
}

describe('MetricTileEdit — scope block DOM characterization (pre-extraction baseline)', () => {
  it('default (Follow-global) scope mode DOM is stable', async () => {
    mockInvoke();
    const { container } = render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    await act(async () => {});
    expect(scopeHtml(container)).toMatchSnapshot();
  });

  it('Saved-filter scope mode DOM is stable', async () => {
    mockInvoke();
    const { container } = render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /saved.filter/i }));
    fireEvent.click(screen.getByRole('radio', { name: /saved.filter/i }));
    await waitFor(() => screen.getByRole('option', { name: /cvi open items/i }));
    await act(async () => {});
    expect(scopeHtml(container)).toMatchSnapshot();
  });

  it('JQL scope mode DOM is stable', async () => {
    mockInvoke();
    const { container } = render(<MetricTileEdit config={{}} />);
    await waitFor(() => screen.getByRole('radio', { name: /jql/i }));
    fireEvent.click(screen.getByRole('radio', { name: /jql/i }));
    await act(async () => {});
    expect(scopeHtml(container)).toMatchSnapshot();
  });
});
