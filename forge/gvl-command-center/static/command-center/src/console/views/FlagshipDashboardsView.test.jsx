import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Any transitive @forge/bridge import (via the real gadget views, if a mock ever misses) must
// not fire a real invoke — stub it. The 7 flagship View modules below are themselves mocked, so
// this is belt-and-suspenders and matches the console/gadget test convention.
const invoke = vi.fn(() => Promise.resolve({ ok: false }));
vi.mock('@forge/bridge', () => ({ invoke: (...a) => invoke(...a), router: { open: vi.fn() } }));

// Mock the 7 flagship gadget View modules with identifiable stubs so this test isolates the
// sub-tab bar + which view is mounted (mirrors AppFrame.test's view-mock pattern). Specifiers
// match FlagshipDashboardsView's own relative imports ('../../gadgets/<n>/<n>GadgetView').
vi.mock('../../gadgets/delivery/DeliveryGadgetView', () => ({ DeliveryGadgetView: () => <div>Delivery panel</div> }));
vi.mock('../../gadgets/throughput/ThroughputGadgetView', () => ({ ThroughputGadgetView: () => <div>Throughput panel</div> }));
vi.mock('../../gadgets/quality/QualityGadgetView', () => ({ QualityGadgetView: () => <div>Quality panel</div> }));
vi.mock('../../gadgets/hours/HoursGadgetView', () => ({ HoursGadgetView: () => <div>Hours panel</div> }));
vi.mock('../../gadgets/flow/FlowGadgetView', () => ({ FlowGadgetView: () => <div>Flow panel</div> }));
vi.mock('../../gadgets/ccb/CcbGadgetView', () => ({ CcbGadgetView: () => <div>CCB panel</div> }));
vi.mock('../../gadgets/sle/SleGadgetView', () => ({ SleGadgetView: () => <div>SLE panel</div> }));

import { FlagshipDashboardsView } from './FlagshipDashboardsView';

const TAB_LABELS = ['Delivery', 'Throughput', 'Quality & SOC2', 'Hours', 'Flow', 'CCB / Release', 'SLE'];

describe('FlagshipDashboardsView', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(() => Promise.resolve({ ok: false }));
  });

  it('renders a tablist with all seven flagship sub-tabs', () => {
    render(<FlagshipDashboardsView />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    for (const label of TAB_LABELS) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('mounts the Delivery view by default and marks its tab selected', () => {
    render(<FlagshipDashboardsView />);
    expect(screen.getByText('Delivery panel')).toBeInTheDocument();
    expect(screen.queryByText('Throughput panel')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Delivery' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches the mounted view when another sub-tab is clicked', () => {
    render(<FlagshipDashboardsView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Throughput' }));
    expect(screen.getByText('Throughput panel')).toBeInTheDocument();
    expect(screen.queryByText('Delivery panel')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Throughput' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Delivery' })).toHaveAttribute('aria-selected', 'false');
  });

  it('mounts each of the seven flagship views when its sub-tab is selected', () => {
    render(<FlagshipDashboardsView />);
    const cases = [
      { tab: 'Quality & SOC2', panel: 'Quality panel' },
      { tab: 'Hours', panel: 'Hours panel' },
      { tab: 'Flow', panel: 'Flow panel' },
      { tab: 'CCB / Release', panel: 'CCB panel' },
      { tab: 'SLE', panel: 'SLE panel' },
    ];
    for (const { tab, panel } of cases) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByText(panel)).toBeInTheDocument();
    }
  });
});
