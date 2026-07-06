import React from 'react';
import { token } from '@atlaskit/tokens';

// Planned provider list — these are NOT yet configured in the manifest or resolvers.
// Provider selection, API key storage, and model configuration arrive in Phase 4.
const PLANNED_PROVIDERS = [
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    notes:
      'Default / recommended for grounded narrative, anomaly explanation, and weekly digest. ' +
      'API key stored as an encrypted Forge environment variable, never in plaintext.',
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    notes:
      'OpenAI REST API. Requires an API key. Model selectable (e.g. gpt-4o).',
  },
  {
    id: 'azure',
    name: 'Azure OpenAI',
    notes:
      'Azure-hosted OpenAI endpoint. Requires an API key and a custom base URL for your deployment.',
  },
  {
    id: 'compatible',
    name: 'OpenAI-compatible / custom gateway',
    notes:
      'OpenRouter, Together AI, self-hosted via a publicly-reachable URL. ' +
      'The URL must be declared in the manifest egress allowlist (requires a redeploy).',
  },
];

function ProviderCard({ provider }) {
  return (
    <div
      style={{
        background: token('elevation.surface.raised'),
        border: `1px solid ${token('color.border')}`,
        borderRadius: 8,
        padding: '12px 16px',
      }}
    >
      <div style={{ fontWeight: 600, fontSize: 14, color: token('color.text'), marginBottom: 4 }}>
        {provider.name}
      </div>
      <div style={{ fontSize: 13, color: token('color.text.subtle'), lineHeight: 1.5 }}>
        {provider.notes}
      </div>
    </div>
  );
}

export function AIProvidersView() {
  return (
    <section aria-label="AI Providers">
      <h1 style={{ fontSize: 20, fontWeight: 700, color: token('color.text'), margin: '0 0 8px' }}>
        AI Providers
      </h1>

      <div
        style={{
          padding: '12px 16px',
          background: token('elevation.surface.raised'),
          border: `1px solid ${token('color.border')}`,
          borderRadius: 8,
          fontSize: 13,
          color: token('color.text'),
          marginBottom: 24,
          lineHeight: 1.6,
        }}
      >
        <strong>AI provider integration is not yet configured.</strong> Provider selection, API key
        storage, and model configuration arrive in <strong>Phase 4</strong>. When ready, the active
        provider will be selectable here, and API keys will be stored as encrypted Forge environment
        variables — never in plaintext, never in client code.
      </div>

      <h2 style={{ fontSize: 15, fontWeight: 600, color: token('color.text'), margin: '0 0 12px' }}>
        Planned providers
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
        {PLANNED_PROVIDERS.map((p) => (
          <ProviderCard key={p.id} provider={p} />
        ))}
      </div>

      <div
        style={{
          fontSize: 12,
          color: token('color.text.subtle'),
          lineHeight: 1.5,
          borderTop: `1px solid ${token('color.border')}`,
          paddingTop: 12,
        }}
      >
        <strong>Note:</strong> Forge functions run in Atlassian's cloud. A custom or self-hosted
        provider requires a publicly-reachable URL declared in the manifest{' '}
        <code>permissions.external.fetch.backend</code> allowlist. A true localhost / LAN model
        is not reachable from the Forge runtime.
      </div>
    </section>
  );
}
