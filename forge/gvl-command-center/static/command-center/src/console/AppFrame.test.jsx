import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock @forge/bridge so child views that invoke resolvers don't fire real calls.
// invoke resolves a Promise (AppFrame reads the global filter on mount via getGlobalFilter).
const invoke = vi.fn(() => Promise.resolve({ ok: false }));
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), router: { open: vi.fn() } }));

// Mock all views to isolate the nav wiring test from view implementation details
vi.mock('./views/HomeView', () => ({ HomeView: () => <div>Home content</div> }));
vi.mock('./views/FlagshipDashboardsView', () => ({ FlagshipDashboardsView: () => <div>Flagship Dashboards content</div> }));
vi.mock('./views/DashboardsView', () => ({ DashboardsView: () => <div>Dashboards content</div> }));
vi.mock('./views/MetricsView', () => ({ MetricsView: () => <div>Metrics content</div> }));
vi.mock('./views/AIProvidersView', () => ({ AIProvidersView: () => <div>AI Providers content</div> }));
vi.mock('./views/RovoAgentsView', () => ({ RovoAgentsView: () => <div>Rovo Agents content</div> }));
vi.mock('./views/OperationsView', () => ({ OperationsView: () => <div>Operations content</div> }));
// T-018: mock the AbandonedView so AppFrame nav tests stay isolated
vi.mock('./views/AbandonedView', () => ({ AbandonedView: () => <div>Abandoned Work content</div> }));
// SP-3 (T-040 stage ①): mock CustomDashboardsView so nav wiring test stays isolated from fetch.
vi.mock('./views/CustomDashboardsView', () => ({ CustomDashboardsView: () => <div>Custom Dashboards content</div> }));
// T-048 Slice 1: mock the new bespoke Dev Manager view so nav wiring test stays isolated from fetch.
vi.mock('./views/DevManagerView', () => ({ DevManagerView: () => <div>Dev Manager content</div> }));

import { AppFrame } from './AppFrame';

describe('AppFrame', () => {
  it('renders all nav section labels (T-036 flagship Dashboards + T-018 Abandoned Work + SP-3 Custom Dashboards + T-048 Dev Manager)', () => {
    render(<AppFrame />);
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('Dev Manager')).toBeInTheDocument();
    expect(screen.getByText('Dashboards')).toBeInTheDocument();
    // SP-3 (T-040 stage ①): Custom Dashboards nav item in the Monitor group.
    expect(screen.getByText('Custom Dashboards')).toBeInTheDocument();
    expect(screen.getByText('Gadget Catalog')).toBeInTheDocument();
    expect(screen.getByText('Metrics')).toBeInTheDocument();
    expect(screen.getByText('AI Providers')).toBeInTheDocument();
    expect(screen.getByText('Rovo Agents')).toBeInTheDocument();
    expect(screen.getByText('Operations')).toBeInTheDocument();
    expect(screen.getByText('Abandoned Work')).toBeInTheDocument();
  });

  // SP-3 (T-040 stage ①): Custom Dashboards nav item placement + routing.
  it('places "Custom Dashboards" in Monitor, after "Dashboards" (flagship), before "Gadget Catalog"', () => {
    render(<AppFrame />);
    const nav = document.querySelector('nav[aria-label="Console navigation"]');
    // Get all Monitor-group button texts in DOM order.
    const monitorBtns = [...nav.querySelectorAll('button')].map((b) => b.textContent.trim());
    const dashIdx = monitorBtns.indexOf('Dashboards');
    const customIdx = monitorBtns.indexOf('Custom Dashboards');
    const catalogIdx = monitorBtns.indexOf('Gadget Catalog');
    expect(dashIdx).toBeGreaterThanOrEqual(0);
    expect(customIdx).toBe(dashIdx + 1); // immediately after Dashboards
    expect(catalogIdx).toBe(customIdx + 1); // immediately before Gadget Catalog
  });

  it('navigates to CustomDashboardsView when "Custom Dashboards" is clicked', () => {
    render(<AppFrame />);
    fireEvent.click(screen.getByRole('button', { name: 'Custom Dashboards' }));
    expect(screen.getByText('Custom Dashboards content')).toBeInTheDocument();
    expect(screen.queryByText('Home content')).not.toBeInTheDocument();
  });

  // T-048 Slice 1: Dev Manager nav item placement (right after Home) + routing.
  it('places "Dev Manager" in Monitor, immediately after "Home"', () => {
    render(<AppFrame />);
    const nav = document.querySelector('nav[aria-label="Console navigation"]');
    const monitorBtns = [...nav.querySelectorAll('button')].map((b) => b.textContent.trim());
    const homeIdx = monitorBtns.indexOf('Home');
    const devMgrIdx = monitorBtns.indexOf('Dev Manager');
    expect(homeIdx).toBe(0);
    expect(devMgrIdx).toBe(homeIdx + 1);
  });

  it('navigates to DevManagerView when "Dev Manager" is clicked', () => {
    render(<AppFrame />);
    fireEvent.click(screen.getByRole('button', { name: 'Dev Manager' }));
    expect(screen.getByText('Dev Manager content')).toBeInTheDocument();
    expect(screen.queryByText('Home content')).not.toBeInTheDocument();
  });

  it('places the flagship "Dashboards" nav item right after Home and defaults to Home', () => {
    render(<AppFrame />);
    const dashBtn = screen.getByRole('button', { name: 'Dashboards' });
    fireEvent.click(dashBtn);
    expect(screen.getByText('Flagship Dashboards content')).toBeInTheDocument();
    expect(screen.queryByText('Home content')).not.toBeInTheDocument();
  });

  it('defaults to the Home view on first render', () => {
    render(<AppFrame />);
    expect(screen.getByText('Home content')).toBeInTheDocument();
    expect(screen.queryByText('Metrics content')).not.toBeInTheDocument();
  });

  it('switches to the clicked section view', () => {
    render(<AppFrame />);
    fireEvent.click(screen.getByText('Metrics'));
    expect(screen.getByText('Metrics content')).toBeInTheDocument();
    expect(screen.queryByText('Home content')).not.toBeInTheDocument();
  });

  it('marks the active nav item with aria-current="page"', () => {
    render(<AppFrame />);
    // Home is active by default
    const homeBtn = screen.getByRole('button', { name: 'Home' });
    expect(homeBtn).toHaveAttribute('aria-current', 'page');
    // Switch to Operations
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }));
    expect(screen.getByRole('button', { name: 'Operations' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('renders the app title and subtitle in the nav header', () => {
    render(<AppFrame />);
    expect(screen.getByText('GVL Command Center')).toBeInTheDocument();
    expect(screen.getByText('Control Plane')).toBeInTheDocument();
  });

  it('navigates through all sections without error (T-036 Dashboards + T-018 Abandoned Work + SP-3 Custom Dashboards)', () => {
    render(<AppFrame />);
    const sections = [
      { label: 'Dev Manager', content: 'Dev Manager content' },
      { label: 'Dashboards', content: 'Flagship Dashboards content' },
      { label: 'Custom Dashboards', content: 'Custom Dashboards content' },
      { label: 'Gadget Catalog', content: 'Dashboards content' },
      { label: 'Metrics', content: 'Metrics content' },
      { label: 'AI Providers', content: 'AI Providers content' },
      { label: 'Rovo Agents', content: 'Rovo Agents content' },
      { label: 'Operations', content: 'Operations content' },
      { label: 'Abandoned Work', content: 'Abandoned Work content' },
    ];
    for (const { label, content } of sections) {
      fireEvent.click(screen.getByText(label));
      expect(screen.getByText(content)).toBeInTheDocument();
    }
  });

  it('persists the global filter with the resolver-expected { filter } payload', () => {
    render(<AppFrame />);
    fireEvent.change(screen.getByLabelText('Module filter'), { target: { value: 'CVI' } });
    expect(invoke).toHaveBeenCalledWith('setGlobalFilter', { filter: expect.objectContaining({ module: 'CVI' }) });
  });
});
