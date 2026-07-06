import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import { token } from '@atlaskit/tokens';
import { Skeleton, EmptyState, ErrorState } from '../../design-system';
import { GADGET_CATALOG } from '../gadgetCatalog';
import { DashboardComposer } from './DashboardComposer';

// Map gadget key → self-fetching View component from the shared catalog.
// Key vocabulary: gvl-prefixed strings matching manifest.yml + gadgetCatalog.js.
const KEY_TO_VIEW = Object.fromEntries(GADGET_CATALOG.map((g) => [g.key, g.View]));

// Async fetch hook — mirrors AbandonedView's useAbandonedWork pattern.
// Three states: loading (skeleton), error (ErrorState), loaded (empty or tabs).
// Never fabricates data or flashes empty during load (null-honoring, T-027/029/030 family).
// `version` bumped after save/delete to trigger a re-fetch without full remount.
function useCustomDashboards(version) {
  const [state, setState] = useState({ loading: true, dashboards: null, error: null });
  useEffect(() => {
    let live = true;
    setState({ loading: true, dashboards: null, error: null });
    invoke('getCustomDashboards')
      .then((r) => {
        if (!live) return;
        if (r && r.ok) {
          setState({ loading: false, dashboards: r.dashboards || [], error: null });
        } else {
          setState({ loading: false, dashboards: null, error: (r && r.error) || 'failed to load dashboards' });
        }
      })
      .catch((e) => {
        if (live) setState({ loading: false, dashboards: null, error: e.message || 'error' });
      });
    return () => { live = false; };
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

// Horizontal sub-tab button — mirrors FlagshipDashboardsView's SubTab for visual parity.
function SubTab({ tab, isActive, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      id={`custom-tab-${tab.id}`}
      aria-selected={isActive}
      aria-controls="custom-tabpanel"
      onClick={() => onSelect(tab.id)}
      style={{
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        padding: '10px 4px',
        marginBottom: -1,
        fontSize: 14,
        lineHeight: 1.4,
        fontWeight: isActive ? 600 : 500,
        color: isActive ? token('color.text') : token('color.text.subtle'),
        borderBottom: `2px solid ${isActive ? token('color.border.selected') : 'transparent'}`,
        whiteSpace: 'nowrap',
      }}
    >
      {tab.name}
    </button>
  );
}

// Renders the active dashboard's gadgets by mapping each saved {key,config,colSpan} to the
// matching *GadgetView. Lays gadgets in a 2-column grid; colSpan (default 1, clamped to 1–2)
// controls how many columns a gadget occupies. Inherits the gadget's own null-honoring
// "—"/no-data display by reusing the real self-fetching views — no stub data injected.
//
// Key includes dashboard.id so switching between two dashboards that share a same-key gadget
// at the same index forces a remount (prevents a one-frame flash of the prior tab's data).
function DashboardPanel({ dashboard }) {
  const gadgets = dashboard.gadgets || [];
  if (!gadgets.length) {
    return <EmptyState message="This dashboard has no gadgets yet." />;
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
      {gadgets.map((g, i) => {
        const View = KEY_TO_VIEW[g.key];
        if (!View) return null;
        const span = Math.min(Math.max(Number(g.colSpan) || 1, 1), 2);
        return (
          <div
            key={`${dashboard.id}-${g.key}-${i}`}
            style={{ gridColumn: `span ${span}` }}
          >
            <View config={g.config || {}} />
          </div>
        );
      })}
    </div>
  );
}

// CustomDashboardsView — lists saved org-shared dashboards as horizontal sub-tabs
// (mirrors FlagshipDashboardsView compose+tab pattern). Each tab renders the saved
// gadgets via their real *GadgetView (self-fetching, null-honoring). Honest empty
// state when no dashboards are saved — never a fabricated tile or 0.
// Admins can create/edit via the DashboardComposer; save errors are server-side (adminOnly).
export function CustomDashboardsView() {
  const [version, setVersion] = useState(0);
  const { loading, dashboards, error } = useCustomDashboards(version);
  const [activeId, setActiveId] = useState(null);
  // composerMode: { open: boolean, editTarget: dashboard|null }
  const [composerMode, setComposerMode] = useState({ open: false, editTarget: null });

  const openNew = () => setComposerMode({ open: true, editTarget: null });
  const openEdit = (dashboard) => setComposerMode({ open: true, editTarget: dashboard });
  const closeComposer = () => {
    setComposerMode({ open: false, editTarget: null });
    setVersion((v) => v + 1); // re-fetch after save/delete
  };

  // Auto-select first dashboard once loaded; switching tabs stores the chosen id.
  const activeDashboard = (dashboards && dashboards.length)
    ? (dashboards.find((d) => d.id === activeId) || dashboards[0])
    : null;

  // When the composer is open, render it (with the section heading preserved for AT).
  if (composerMode.open) {
    return (
      <section aria-label="Custom Dashboards">
        <DashboardComposer
          dashboards={dashboards || []}
          editTarget={composerMode.editTarget}
          onClose={closeComposer}
        />
      </section>
    );
  }

  return (
    <section aria-label="Custom Dashboards">
      {/* Heading row: title + "New dashboard" button */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 4, flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: 0 }}>
          Custom Dashboards
        </h1>
        {!loading && !error && (
          <button
            type="button"
            onClick={openNew}
            style={{
              fontSize: 13, fontWeight: 600, border: `1px solid ${token('color.border.selected')}`,
              borderRadius: 3, padding: '3px 12px', cursor: 'pointer',
              background: token('color.background.selected'), color: token('color.text.selected'),
            }}
          >
            + New dashboard
          </button>
        )}
      </div>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), margin: '0 0 12px', lineHeight: 1.5 }}>
        Admin-created dashboards shared across the org. Admins can create and edit; everyone can view.
      </p>

      {loading && <Skeleton height={200} />}
      {!loading && error && <ErrorState message={error} />}

      {/* Honest empty state — only shown after a successful load with zero dashboards (not during load). */}
      {!loading && !error && dashboards && dashboards.length === 0 && (
        <EmptyState message="No custom dashboards yet — create one." />
      )}

      {/* Tabs + panel — only when dashboards are present. */}
      {!loading && !error && dashboards && dashboards.length > 0 && (
        <>
          <div
            role="tablist"
            aria-label="Custom Dashboards"
            style={{
              display: 'flex',
              gap: 20,
              alignItems: 'flex-end',
              borderBottom: `1px solid ${token('color.border')}`,
              marginBottom: 20,
              overflowX: 'auto',
            }}
          >
            {dashboards.map((d) => (
              <SubTab
                key={d.id}
                tab={d}
                isActive={!!(activeDashboard && d.id === activeDashboard.id)}
                onSelect={setActiveId}
              />
            ))}
          </div>

          <div
            id="custom-tabpanel"
            role="tabpanel"
            aria-labelledby={activeDashboard ? `custom-tab-${activeDashboard.id}` : undefined}
          >
            {activeDashboard && (
              <>
                {/* Edit affordance — hidden for preset (read-only) dashboards (T-043 Slice 2 F-5).
                    Preset dashboards are code-managed; only admin-created dashboards are editable. */}
                {!activeDashboard.preset && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                    <button
                      type="button"
                      onClick={() => openEdit(activeDashboard)}
                      style={{
                        fontSize: 12, fontWeight: 600, border: `1px solid ${token('color.border')}`,
                        borderRadius: 3, padding: '3px 10px', cursor: 'pointer',
                        background: token('elevation.surface'), color: token('color.text.subtle'),
                      }}
                    >
                      Edit dashboard
                    </button>
                  </div>
                )}
                <DashboardPanel dashboard={activeDashboard} />
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
