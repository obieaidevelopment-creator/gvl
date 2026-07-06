import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a) }));

import { RovoAgentsView } from './RovoAgentsView';

describe('RovoAgentsView', () => {
  it('renders the GVL Work Breakdown agent from manifest data', () => {
    render(<RovoAgentsView />);
    expect(screen.getByText('GVL Work Breakdown')).toBeInTheDocument();
    expect(screen.getByText(/Breaks work down/i)).toBeInTheDocument();
  });

  it('displays conversation starters for each agent', () => {
    render(<RovoAgentsView />);
    expect(screen.getByText('Break an Epic into Stories')).toBeInTheDocument();
    expect(screen.getByText('Break a Story into Tech + QA Tasks')).toBeInTheDocument();
    expect(screen.getByText('Break a Project into Epics')).toBeInTheDocument();
  });

  it('shows manifest-reflection notice and Phase 4 deferred notice with no enable/disable buttons', () => {
    render(<RovoAgentsView />);
    expect(screen.getByText(/manifest\.yml/i)).toBeInTheDocument();
    expect(screen.getByText(/Phase 4/)).toBeInTheDocument();
    // No enable/disable toggle — agent definitions require a manifest redeploy to change
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('makes no resolver calls (static manifest reflection)', () => {
    render(<RovoAgentsView />);
    expect(invoke).not.toHaveBeenCalled();
  });
});
