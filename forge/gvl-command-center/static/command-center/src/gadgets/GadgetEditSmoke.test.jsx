// Smoke test: all 12 *GadgetEdit components mount without error, both with and without the
// optional onSubmit prop (Step A of SP-3 / T-040 stage ②). These tests guard against
// regressions when the onSubmit refactor is applied mechanically across all 12 files.
import { describe, it, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';

// Mock @forge/bridge — all Edits import view (and some invoke) from here.
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn().mockResolvedValue([]),
  view: { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

// Mock all *GadgetView sub-components (used as live previews inside their Edit panels).
// Without mocks these fire async resolver calls that are irrelevant to a mount smoke test.
vi.mock('./chart/ChartGadgetView', () => ({ ChartGadgetView: () => null }));
vi.mock('./delivery/DeliveryGadgetView', () => ({ DeliveryGadgetView: () => null }));
vi.mock('./throughput/ThroughputGadgetView', () => ({ ThroughputGadgetView: () => null }));
vi.mock('./quality/QualityGadgetView', () => ({ QualityGadgetView: () => null }));
vi.mock('./hours/HoursGadgetView', () => ({ HoursGadgetView: () => null }));
vi.mock('./flow/FlowGadgetView', () => ({ FlowGadgetView: () => null }));
vi.mock('./ccb/CcbGadgetView', () => ({ CcbGadgetView: () => null }));
vi.mock('./sle/SleGadgetView', () => ({ SleGadgetView: () => null }));
vi.mock('./metric-tile/MetricTileView', () => ({ MetricTileView: () => null }));
vi.mock('./issue-list/IssueListView', () => ({ IssueListView: () => null }));
// AbandonedGadgetEdit and ControllerEdit do not import a *View sub-component.

import { ChartGadgetEdit } from './chart/ChartGadgetEdit';
import { DeliveryGadgetEdit } from './delivery/DeliveryGadgetEdit';
import { ThroughputGadgetEdit } from './throughput/ThroughputGadgetEdit';
import { QualityGadgetEdit } from './quality/QualityGadgetEdit';
import { HoursGadgetEdit } from './hours/HoursGadgetEdit';
import { FlowGadgetEdit } from './flow/FlowGadgetEdit';
import { CcbGadgetEdit } from './ccb/CcbGadgetEdit';
import { SleGadgetEdit } from './sle/SleGadgetEdit';
import { AbandonedGadgetEdit } from './abandoned/AbandonedGadgetEdit';
import { MetricTileEdit } from './metric-tile/MetricTileEdit';
import { IssueListEdit } from './issue-list/IssueListEdit';
import { ControllerEdit } from './controller/ControllerEdit';

beforeEach(() => { submit.mockReset(); });

const EDITS = [
  { name: 'ChartGadgetEdit', Edit: ChartGadgetEdit },
  { name: 'DeliveryGadgetEdit', Edit: DeliveryGadgetEdit },
  { name: 'ThroughputGadgetEdit', Edit: ThroughputGadgetEdit },
  { name: 'QualityGadgetEdit', Edit: QualityGadgetEdit },
  { name: 'HoursGadgetEdit', Edit: HoursGadgetEdit },
  { name: 'FlowGadgetEdit', Edit: FlowGadgetEdit },
  { name: 'CcbGadgetEdit', Edit: CcbGadgetEdit },
  { name: 'SleGadgetEdit', Edit: SleGadgetEdit },
  { name: 'AbandonedGadgetEdit', Edit: AbandonedGadgetEdit },
  { name: 'MetricTileEdit', Edit: MetricTileEdit },
  { name: 'IssueListEdit', Edit: IssueListEdit },
  { name: 'ControllerEdit', Edit: ControllerEdit },
];

// ControllerEdit uses "Done" (not "Save") — it does not have the dual-Save confusion.
// All other 11 edits should say "Apply" in the composer context (onSubmit present)
// and "Save" in the live Forge path (onSubmit absent).
const EDITS_WITH_SAVE_BUTTON = EDITS.filter(({ name }) => name !== 'ControllerEdit');

describe('GadgetEdit onSubmit prop — mount smoke', () => {
  EDITS.forEach(({ name, Edit }) => {
    it(`${name}: mounts without error (onSubmit absent)`, async () => {
      render(<Edit config={{}} />);
      // Flush any async effects (e.g. MetricTileEdit's invoke().then(setMetrics))
      // so the suite is act()-warning-clean.
      await act(async () => {});
    });

    it(`${name}: mounts without error (onSubmit present)`, async () => {
      render(<Edit config={{}} onSubmit={vi.fn()} />);
      await act(async () => {});
    });
  });
});

// ── Apply/Save button label (fix #3) ────────────────────────────────────────
// Inner edit button should say "Apply" when used inside the composer (onSubmit present)
// and "Save" for the live Forge gadget-config path (onSubmit absent).
// ControllerEdit is exempt — it uses "Done", not "Save", so there is no dual-Save confusion.
import { screen } from '@testing-library/react';

describe('GadgetEdit inner submit button label', () => {
  EDITS_WITH_SAVE_BUTTON.forEach(({ name, Edit }) => {
    it(`${name}: button says "Apply" when onSubmit is present (composer context)`, async () => {
      const { unmount } = render(<Edit config={{}} onSubmit={vi.fn()} />);
      await act(async () => {});
      expect(screen.getByRole('button', { name: /^apply$/i })).toBeInTheDocument();
      unmount();
    });

    it(`${name}: button says "Save" when onSubmit is absent (live Forge path unchanged)`, async () => {
      const { unmount } = render(<Edit config={{}} />);
      await act(async () => {});
      expect(screen.getByRole('button', { name: /^save$/i })).toBeInTheDocument();
      unmount();
    });
  });
});
