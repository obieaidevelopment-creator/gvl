import React from 'react';
import { ChartCard, Lozenge, surface } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useResolver } from '../shared/useResolver';

// Scenario badge colour intent
const SCENARIO_INTENT = {
  S1: 'warning',   // orphaned
  S2: 'danger',    // closed-parent / open-child
  S3: 'danger',    // aged bug
  S4: 'warning',   // stuck-in-Resolved
  S5: 'danger',    // deactivated owner
  S6: 'warning',   // stale WIP
};

const SCENARIO_LABEL = {
  S1: 'Orphaned',
  S2: 'Closed parent',
  S3: 'Aged bug',
  S4: 'Stuck resolved',
  S5: 'Owner left',
  S6: 'Stale WIP',
};

const RUNG_LABEL = {
  1: 'Parent owner',
  2: 'Module lead',
  3: 'Triage queue',
  4: 'Governance',
};

// Null-honoring helper: returns the display string for a derived owner.
function ownerDisplay(derivedOwner) {
  if (!derivedOwner || !derivedOwner.accountId) return 'Unresolved (must-create dependency)';
  return `${derivedOwner.accountId} via ${RUNG_LABEL[derivedOwner.rung] || 'unknown rung'}`;
}

export function AbandonedGadgetView({ config }) {
  const title = (config && config.title && config.title.trim()) || 'Abandoned Work';
  const { loading, data, error } = useResolver('getAbandonedWork');

  if (loading) return <GadgetFrame loading />;
  if (error) return <GadgetFrame error={error} />;
  // Null-honoring: empty snapshot → "no data" message, not a fabricated count
  if (!data) return <GadgetFrame loading />;

  const items = data.items || [];
  const degraded = !!data.degraded;
  // null-honoring: totalFlagged is null when degraded (failed read), 0 for genuine all-clear.
  const totalFlagged = data.totalFlagged != null ? data.totalFlagged : null;
  const generatedAt = data.generatedAt;

  // Build the caption — surface degraded state so the gadget never silently shows stale 0.
  const caption = generatedAt
    ? `Last scanned: ${new Date(generatedAt).toLocaleDateString()}${degraded ? ' (partial — some signals failed)' : ''}`
    : degraded
      ? 'Detection error — results unavailable'
      : 'Detection pending — trigger the weekly sweep first';

  return (
    <ChartCard title={title} caption={caption}>
      {/* Degraded banner — shown when any signal read failed during the last sweep. */}
      {degraded && (
        <div
          role="alert"
          style={{
            fontSize: 12,
            color: surface.subtext,
            marginBottom: 8,
            padding: '6px 8px',
            background: surface.card,
            borderRadius: 4,
          }}
        >
          Detection error — results may be stale or incomplete. Do not treat 0 as all-clear.
        </div>
      )}
      {totalFlagged === 0 && !degraded ? (
        <div style={{ color: surface.subtext, fontSize: 13, padding: '12px 0' }}>
          No abandoned items detected.
        </div>
      ) : totalFlagged === null && degraded ? (
        <div style={{ color: surface.subtext, fontSize: 13, padding: '12px 0' }}>
          Detection failed — no data available.
        </div>
      ) : (
        <div>
          <div style={{ marginBottom: 8, fontSize: 13, color: surface.subtext }}>
            {totalFlagged} flagged item{totalFlagged !== 1 ? 's' : ''}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.slice(0, 20).map((item) => (
              <div
                key={item.key}
                style={{
                  background: surface.card,
                  border: `1px solid ${surface.border}`,
                  borderRadius: 6,
                  padding: '8px 10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{item.key}</span>
                    <span style={{ marginLeft: 8, fontSize: 13, color: surface.text }}>{item.summary}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'wrap' }}>
                    {(item.scenarios || []).map((s) => (
                      <Lozenge key={s} intent={SCENARIO_INTENT[s] || 'default'}>
                        {SCENARIO_LABEL[s] || s}
                      </Lozenge>
                    ))}
                  </div>
                </div>
                <div style={{ marginTop: 4, fontSize: 11, color: surface.subtext }}>
                  Owner: {ownerDisplay(item.derivedOwner)}
                  {item.module ? ` · ${item.module}` : ''}
                </div>
              </div>
            ))}
            {items.length > 20 && (
              <div style={{ fontSize: 12, color: surface.subtext, textAlign: 'center' }}>
                + {items.length - 20} more — view the Abandoned Work console report for the full list.
              </div>
            )}
          </div>
        </div>
      )}
    </ChartCard>
  );
}
