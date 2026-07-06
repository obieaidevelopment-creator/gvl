import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { AIProvidersView } from './AIProvidersView';

describe('AIProvidersView', () => {
  it('shows that AI provider integration is not yet configured', () => {
    render(<AIProvidersView />);
    expect(screen.getByText(/not yet configured/i)).toBeInTheDocument();
    expect(screen.getByText(/Phase 4/)).toBeInTheDocument();
  });

  it('lists planned providers as read-only text', () => {
    render(<AIProvidersView />);
    expect(screen.getByText(/Anthropic \(Claude\)/i)).toBeInTheDocument();
    expect(screen.getByText('OpenAI (ChatGPT)')).toBeInTheDocument();
    expect(screen.getByText('Azure OpenAI')).toBeInTheDocument();
  });

  it('renders no forms or interactive controls (honest read-only)', () => {
    render(<AIProvidersView />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('makes no resolver calls (static, configuration not built yet)', () => {
    render(<AIProvidersView />);
    expect(invoke).not.toHaveBeenCalled();
  });
});
