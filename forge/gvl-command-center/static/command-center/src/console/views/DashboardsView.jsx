import React from 'react';
import { token } from '@atlaskit/tokens';
import { GadgetPreviewCard } from '../GadgetPreviewCard';
import { GADGET_CATALOG } from '../gadgetCatalog';

// Gadget Catalog — a LIVE gallery of every GVL dashboard gadget. Each card renders the gadget's
// actual (height-capped, lazy-mounted) GadgetView with real data plus a one-line "how to add it
// to a Jira dashboard" note. Replaces the old static description cards.
// Archived (bespoke flagship) gadgets stay in the gallery but sort last — same rule as the
// composer picker (DashboardComposer.jsx).
const SORTED_CATALOG = [...GADGET_CATALOG].sort(
  (a, b) => (a.archived === true ? 1 : 0) - (b.archived === true ? 1 : 0),
);

export function DashboardsView() {
  return (
    <section aria-label="Dashboards and Gadgets">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 8px' }}>
        Dashboards &amp; Gadgets
      </h1>
      <p style={{ fontSize: 14, color: token('color.text.subtle'), marginBottom: 12, lineHeight: 1.5 }}>
        Live previews of every GVL dashboard gadget. Open any Jira dashboard, click{' '}
        <em>Add gadget</em>, and search for the gadget by name to add it.
      </p>

      <div
        style={{
          padding: '8px 12px',
          background: token('elevation.surface.raised'),
          border: `1px solid ${token('color.border')}`,
          borderRadius: 6,
          fontSize: 12,
          color: token('color.text.subtle'),
          marginBottom: 20,
          lineHeight: 1.5,
        }}
      >
        These are the <code>jira:dashboardGadget</code> modules in <code>manifest.yml</code>, shown
        as live previews. One-click role-dashboard provisioning (Leadership · Delivery / PM ·
        Engineering · Compliance/Audit) arrives in <strong>Phase 2</strong>.
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: 16,
          alignItems: 'start',
        }}
      >
        {SORTED_CATALOG.map((g) => (
          <GadgetPreviewCard key={g.key} gadget={g} />
        ))}
      </div>
    </section>
  );
}
