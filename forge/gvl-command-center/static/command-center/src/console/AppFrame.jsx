import React, { useEffect, useState } from 'react';
import { token } from '@atlaskit/tokens';
import { invoke } from '@forge/bridge';
import { HomeView } from './views/HomeView';
// T-036 (D-021): the 7 flagship dashboards restored into the console as a "Dashboards" view.
import { FlagshipDashboardsView } from './views/FlagshipDashboardsView';
import { DashboardsView } from './views/DashboardsView';
import { MetricsView } from './views/MetricsView';
// AIProvidersView is intentionally NOT wired into the nav: AI provider integration is unbuilt
// (Phase 4), so exposing it under "Configure" implied a capability that doesn't exist. The view
// component is retained for when Phase 4 lands — re-add the import + NAV_ITEMS/VIEWS entries then.
import { RovoAgentsView } from './views/RovoAgentsView';
import { OperationsView } from './views/OperationsView';
// T-018: Abandoned-work governance console report (read-only, D-016/T-021)
import { AbandonedView } from './views/AbandonedView';
// SP-3 (T-040 stage ①): custom-dashboard read view — list saved org dashboards as sub-tabs.
import { CustomDashboardsView } from './views/CustomDashboardsView';
// T-048 Slice 1: bespoke Dev Manager persona dashboard (top-strip KPIs) — additive, client-side
// only nav entry; does not replace the hidden-later role-dev-manager preset (D-016/D-022).
import { DevManagerView } from './views/DevManagerView';

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', group: 'Monitor' },
  // T-048 Slice 1: right after Home — a persona-bespoke overview page.
  { id: 'dev-manager', label: 'Dev Manager', group: 'Monitor' },
  { id: 'flagship-dashboards', label: 'Dashboards', group: 'Monitor' },
  // SP-3 (T-040 stage ①): Custom Dashboards — after "Dashboards", before "Gadget Catalog".
  { id: 'custom-dashboards', label: 'Custom Dashboards', group: 'Monitor' },
  { id: 'dashboards', label: 'Gadget Catalog', group: 'Monitor' },
  { id: 'metrics', label: 'Metrics', group: 'Monitor' },
  { id: 'abandoned', label: 'Abandoned Work', group: 'Monitor' },
  { id: 'rovo-agents', label: 'Rovo Agents', group: 'Configure' },
  { id: 'operations', label: 'Operations', group: 'Configure' },
];

const VIEWS = {
  home: HomeView,
  'dev-manager': DevManagerView,
  'flagship-dashboards': FlagshipDashboardsView,
  // SP-3 (T-040 stage ①): custom-dashboards read view.
  'custom-dashboards': CustomDashboardsView,
  dashboards: DashboardsView,
  metrics: MetricsView,
  'rovo-agents': RovoAgentsView,
  operations: OperationsView,
  abandoned: AbandonedView,
};

// Inline ADS-style line icons (aria-hidden so nav buttons keep their text name).
const ICON = {
  home: 'M3 10.5 12 3l9 7.5 M5 9.5V20h14V9.5',
  // T-048: person-in-frame (a persona-bespoke overview, distinct from the generic chart glyphs).
  'dev-manager': 'M12 12a4 4 0 100-8 4 4 0 000 8z M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8',
  'flagship-dashboards': 'M4 4v16h16 M8 14l3-4 3 3 4-6', // chart-in-frame (flagship dashboards)
  // SP-3 (T-040 stage ①): custom-dashboards — star-in-frame (custom/org dashboards).
  'custom-dashboards': 'M4 4v16h16 M12 8l1.2 2.5L16 11l-2 2 .5 2.8L12 14.5l-2.5 1.3.5-2.8-2-2 2.8-.5z',
  dashboards: null, // rendered as a 2x2 grid below
  metrics: 'M4 20V11 M10 20V4 M16 20v-6 M22 20H2',
  abandoned: 'M12 3 3 8v8l9 5 9-5V8z M3 8l9 5 9-5 M12 13v8',
  'ai-providers': 'M12 3l1.9 4.3L18 9l-4.1 1.7L12 15l-1.9-4.3L6 9l4.1-1.7z',
  'rovo-agents': null, // robot glyph below
  operations: null, // sliders glyph below
};

function NavIcon({ id }) {
  const common = {
    width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
    strokeLinejoin: 'round', 'aria-hidden': true, focusable: false,
  };
  if (id === 'dashboards') {
    return (
      <svg {...common}>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (id === 'rovo-agents') {
    return (
      <svg {...common}>
        <rect x="4.5" y="7" width="15" height="12" rx="3" /><path d="M12 3v4 M9 12h.01 M15 12h.01 M9.5 16h5" />
      </svg>
    );
  }
  if (id === 'operations') {
    return (
      <svg {...common}>
        <path d="M4 7h10 M18 7h2 M4 12h2 M10 12h10 M4 17h7 M15 17h5" />
        <circle cx="16" cy="7" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="13" cy="17" r="2" />
      </svg>
    );
  }
  return <svg {...common}><path d={ICON[id]} /></svg>;
}

const MODULES = ['CVI', 'EIA', 'MVL', 'PTF', 'VFD'];
const RANGES = [
  { id: 'all', label: 'All time' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '365d', label: 'Last 12 months' },
];

function rangeToDates(id) {
  if (id === 'all') return null;
  const days = { '30d': 30, '90d': 90, '365d': 365 }[id];
  if (!days) return null;
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

// Native-styled select control (chevron + label).
function FilterSelect({ ariaLabel, value, options, onChange, icon }) {
  return (
    <label
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        background: token('elevation.surface'), border: `1px solid ${token('color.border')}`,
        borderRadius: 3, padding: '5px 8px', fontSize: 14, color: token('color.text'), cursor: 'pointer',
      }}
    >
      {icon}
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          border: 'none', background: 'transparent', font: 'inherit', color: 'inherit',
          cursor: 'pointer', outline: 'none', appearance: 'none', paddingRight: 2,
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

// The global module/date filter shown in the top bar. Reads the current dashboard-wide
// filter and writes it via setGlobalFilter (the same filter the dashboard gadgets read).
function useGlobalFilterControl() {
  const [module, setModule] = useState('all');
  const [range, setRange] = useState('all');
  useEffect(() => {
    let live = true;
    invoke('getGlobalFilter')
      .then((r) => {
        if (!live || !r || !r.ok || !r.filter) return;
        if (r.filter.module) setModule(r.filter.module);
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const apply = (nextModule, nextRange) => {
    setModule(nextModule);
    setRange(nextRange);
    const filter = {
      module: nextModule === 'all' ? null : nextModule,
      dateRange: rangeToDates(nextRange),
    };
    // Resolver reads req.payload.filter (validateFilter) — must wrap, else it's a silent no-op.
    invoke('setGlobalFilter', { filter }).catch(() => {});
  };
  return { module, range, apply };
}

// AppFrame — the console shell. Left rail (brand + grouped nav + env footer) and a work
// area (top bar with breadcrumb, page title, global filter and avatar) over the active view.
// Theme is applied by the app entry (main.jsx calls initTheme → colorMode light).
export function AppFrame() {
  const [activeId, setActiveId] = useState('home');
  const ActiveView = VIEWS[activeId] || HomeView;
  const groups = ['Monitor', 'Configure'];
  const { module, range, apply } = useGlobalFilterControl();

  return (
    <div
      style={{
        display: 'flex', minHeight: '100vh',
        background: token('elevation.surface.sunken'),
        color: token('color.text'),
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      }}
    >
      {/* Left rail */}
      <nav
        aria-label="Console navigation"
        style={{
          width: 240, flexShrink: 0,
          borderRight: `1px solid ${token('color.border')}`,
          background: token('elevation.surface'),
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '16px 16px 14px', borderBottom: `1px solid ${token('color.border')}` }}>
          <span
            style={{
              width: 32, height: 32, borderRadius: 8, flexShrink: 0,
              background: `linear-gradient(135deg, ${token('color.background.brand.bold')}, ${token('color.background.brand.boldest', '#0747A6')})`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: token('elevation.shadow.raised'),
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="8" /><path d="M12 4v3 M12 17v3 M4 12h3 M17 12h3" /><circle cx="12" cy="12" r="2.4" fill="#fff" stroke="none" />
            </svg>
          </span>
          <span>
            <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2, color: token('color.text') }}>GVL Command Center</div>
            <div style={{ fontSize: 11, color: token('color.text.subtlest'), marginTop: 1 }}>Control Plane</div>
          </span>
        </div>

        {/* Nav groups */}
        <div style={{ padding: '8px 12px', flex: 1, overflowY: 'auto' }}>
          {groups.map((g) => (
            <div key={g} style={{ marginTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: token('color.text.subtlest'), padding: '4px 8px 6px' }}>
                {g}
              </div>
              {NAV_ITEMS.filter((n) => n.group === g).map((item) => {
                const isActive = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    style={{
                      position: 'relative', display: 'flex', alignItems: 'center', gap: 11,
                      width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer',
                      padding: '8px 10px', margin: '1px 0', borderRadius: 6,
                      background: isActive ? token('color.background.selected') : 'transparent',
                      color: isActive ? token('color.text.selected') : token('color.text.subtle'),
                      fontSize: 14, fontWeight: isActive ? 600 : 500, lineHeight: 1.4,
                    }}
                  >
                    {isActive && (
                      <span aria-hidden="true" style={{ position: 'absolute', left: -12, top: 6, bottom: 6, width: 3, borderRadius: '0 3px 3px 0', background: token('color.border.selected') }} />
                    )}
                    <NavIcon id={item.id} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Env footer */}
        <div style={{ padding: '14px 16px', borderTop: `1px solid ${token('color.border')}`, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: token('color.icon.success'), boxShadow: `0 0 0 3px ${token('color.background.success')}` }} />
          <span style={{ fontSize: 12, color: token('color.text.subtle') }}>Sandbox</span>
        </div>
      </nav>

      {/* Work area */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 24px', background: token('elevation.surface'), borderBottom: `1px solid ${token('color.border')}` }}>
          <div style={{ fontSize: 13, color: token('color.text.subtlest') }}>
            Apps / <span style={{ color: token('color.text'), fontWeight: 600 }}>Command Center</span>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: token('color.text.subtlest') }}>Filter</span>
            <FilterSelect
              ariaLabel="Module filter"
              value={module}
              onChange={(v) => apply(v, range)}
              options={[{ value: 'all', label: 'All modules' }, ...MODULES.map((m) => ({ value: m, label: m }))]}
            />
            <FilterSelect
              ariaLabel="Date range filter"
              value={range}
              onChange={(v) => apply(module, v)}
              options={RANGES.map((r) => ({ value: r.id, label: r.label }))}
            />
            <span
              aria-hidden="true"
              style={{ width: 32, height: 32, borderRadius: '50%', background: token('color.background.accent.purple.subtle', '#6554C0'), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}
            >
              OB
            </span>
          </div>
        </div>

        <main style={{ flex: 1, padding: 24, overflow: 'auto', color: token('color.text') }}>
          <ActiveView />
        </main>
      </div>
    </div>
  );
}
