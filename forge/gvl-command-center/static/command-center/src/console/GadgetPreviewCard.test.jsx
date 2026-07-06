import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { GadgetPreviewCard } from './GadgetPreviewCard';

// A trivial stand-in gadget View so the mount-behaviour test doesn't depend on any resolver.
function StubView({ config }) {
  return <div data-testid="stub-view">stub:{config ? config.marker : 'none'}</div>;
}

describe('GadgetPreviewCard', () => {
  it('mounts the gadget View immediately when IntersectionObserver is unavailable (jsdom fallback)', () => {
    // jsdom does not implement IntersectionObserver, so the card must fall back to mounting now.
    expect(typeof IntersectionObserver).toBe('undefined');
    render(<GadgetPreviewCard gadget={{ key: 'x', title: 'GVL Delivery', View: StubView, config: { marker: 'ok' } }} />);
    expect(screen.getByTestId('stub-view')).toHaveTextContent('stub:ok');
  });

  it('renders the gadget title and a one-line "Add gadget → <name>" note', () => {
    render(<GadgetPreviewCard gadget={{ key: 'x', title: 'GVL Delivery', View: StubView, config: {} }} />);
    // Title appears in the card header (exact node) …
    expect(screen.getByText('GVL Delivery')).toBeInTheDocument();
    // … and the add-to-dashboard instruction names the gadget.
    expect(screen.getByText(/Add gadget → GVL Delivery/)).toBeInTheDocument();
  });

  it('makes the preview region non-interactive (pointer-events:none + aria-hidden) so clicking a preview cannot operate the live gadget', () => {
    render(<GadgetPreviewCard gadget={{ key: 'x', title: 'GVL Delivery', View: StubView, config: {} }} />);
    const region = screen.getByTestId('gadget-preview');
    expect(region).toHaveStyle({ pointerEvents: 'none' });
    expect(region).toHaveAttribute('aria-hidden', 'true');
    // the live View is mounted INSIDE the swallowing region
    expect(region).toContainElement(screen.getByTestId('stub-view'));
  });
});
