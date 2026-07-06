import React from 'react';
import { token } from '@atlaskit/tokens';
import { Lozenge } from '../../design-system';
import { ROVO_AGENTS } from '../manifest-data';

function AgentCard({ agent }) {
  return (
    <div
      style={{
        background: token('elevation.surface.raised'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        padding: '14px 16px',
        marginBottom: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, fontSize: 15, color: token('color.text') }}>{agent.name}</span>
        <Lozenge intent="success">active</Lozenge>
      </div>

      <p style={{ fontSize: 13, color: token('color.text.subtle'), margin: '0 0 12px', lineHeight: 1.5 }}>
        {agent.description}
      </p>

      {agent.conversationStarters.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: token('color.text.subtle'),
              marginBottom: 6,
            }}
          >
            Conversation starters
          </div>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13, color: token('color.text'), lineHeight: 1.6 }}>
            {agent.conversationStarters.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {agent.actions.length > 0 && (
        <div
          style={{
            fontSize: 12,
            color: token('color.text.subtle'),
          }}
        >
          <strong style={{ color: token('color.text') }}>Actions:</strong>{' '}
          {agent.actions.join(', ')}
        </div>
      )}
    </div>
  );
}

export function RovoAgentsView() {
  return (
    <section aria-label="Rovo Agents">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 8px' }}>
        Rovo Agents
      </h1>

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
        Agent definitions are managed in <code>manifest.yml</code> and require a redeploy to change.
        Enable/disable controls and new-agent management arrive in <strong>Phase 4</strong>.
      </div>

      {ROVO_AGENTS.length === 0 ? (
        <div style={{ fontSize: 14, color: token('color.text.subtle') }}>
          No Rovo agents defined in the manifest.
        </div>
      ) : (
        ROVO_AGENTS.map((agent) => <AgentCard key={agent.key} agent={agent} />)
      )}
    </section>
  );
}
