import React, { useState } from 'react';
import { token } from '@atlaskit/tokens';
import { DeliveryGadgetView } from '../../gadgets/delivery/DeliveryGadgetView';
import { ThroughputGadgetView } from '../../gadgets/throughput/ThroughputGadgetView';
import { QualityGadgetView } from '../../gadgets/quality/QualityGadgetView';
import { HoursGadgetView } from '../../gadgets/hours/HoursGadgetView';
import { FlowGadgetView } from '../../gadgets/flow/FlowGadgetView';
import { CcbGadgetView } from '../../gadgets/ccb/CcbGadgetView';
import { SleGadgetView } from '../../gadgets/sle/SleGadgetView';

// T-036 (D-021): the 7 flagship dashboards restored INTO the console as a "Dashboards" view
// with a horizontal sub-tab bar (image-#3 parity). Each *GadgetView is REUSED verbatim — it
// self-fetches via useResolver/useMetric and reads the top-bar global filter via useGlobalFilter.
// Sub-tab selection is client-side state; the active view mounts below the bar (config={{}}).
const TABS = [
  { id: 'delivery', label: 'Delivery', View: DeliveryGadgetView },
  { id: 'throughput', label: 'Throughput', View: ThroughputGadgetView },
  { id: 'quality', label: 'Quality & SOC2', View: QualityGadgetView },
  { id: 'hours', label: 'Hours', View: HoursGadgetView },
  { id: 'flow', label: 'Flow', View: FlowGadgetView },
  { id: 'ccb', label: 'CCB / Release', View: CcbGadgetView },
  { id: 'sle', label: 'SLE', View: SleGadgetView },
];

// Native-ADS horizontal sub-tab (underlined active tab). Mirrors @atlaskit/tabs: a subtle
// bottom rule under the row, a 2px selected underline + selected text colour on the active tab.
function SubTab({ tab, isActive, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      id={`flagship-tab-${tab.id}`}
      aria-selected={isActive}
      aria-controls="flagship-tabpanel"
      onClick={() => onSelect(tab.id)}
      style={{
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        padding: '10px 4px',
        marginBottom: -1, // overlap the tablist bottom rule so the underline sits on it
        fontSize: 14,
        lineHeight: 1.4,
        fontWeight: isActive ? 600 : 500,
        color: isActive ? token('color.text') : token('color.text.subtle'),
        borderBottom: `2px solid ${isActive ? token('color.border.selected') : 'transparent'}`,
        whiteSpace: 'nowrap',
      }}
    >
      {tab.label}
    </button>
  );
}

export function FlagshipDashboardsView() {
  const [activeId, setActiveId] = useState('delivery');
  const active = TABS.find((t) => t.id === activeId) || TABS[0];
  const ActiveView = active.View;

  return (
    <section aria-label="Flagship dashboards">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 4px' }}>
        Dashboards
      </h1>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), margin: '0 0 12px', lineHeight: 1.5 }}>
        The seven flagship dashboards. Use the top-bar filter to scope by module and date; switch
        dashboards with the tabs below.
      </p>

      <div
        role="tablist"
        aria-label="Flagship dashboards"
        style={{
          display: 'flex',
          gap: 20,
          alignItems: 'flex-end',
          borderBottom: `1px solid ${token('color.border')}`,
          marginBottom: 20,
          overflowX: 'auto',
        }}
      >
        {TABS.map((tab) => (
          <SubTab key={tab.id} tab={tab} isActive={tab.id === activeId} onSelect={setActiveId} />
        ))}
      </div>

      <div id="flagship-tabpanel" role="tabpanel" aria-labelledby={`flagship-tab-${active.id}`}>
        <ActiveView config={{}} />
      </div>
    </section>
  );
}
