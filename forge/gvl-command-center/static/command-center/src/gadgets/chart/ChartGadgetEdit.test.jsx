import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const invoke = vi.fn();
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  view:   { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

// Stub out the live-preview component to avoid recharts + snapshot fetch noise in edit tests.
vi.mock('./ChartGadgetView', () => ({
  ChartGadgetView: ({ config }) => <div data-testid="chart-preview">{config.metricId}</div>,
}));

import { ChartGadgetEdit } from './ChartGadgetEdit';

beforeEach(() => { invoke.mockReset(); submit.mockReset(); });

const CATALOG = [
  { id: 'ccb-open',   name: 'Open CCB changes',   valueShape: 'scalar' },
  { id: 'aging-wip',  name: 'Aging WIP',           valueShape: 'series' },
  { id: 'on-time-pct', name: 'On-time delivery %', valueShape: 'scalar' },
];

describe('ChartGadgetEdit', () => {
  it('renders metric picker, chart type, title, and date range', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    expect(screen.getByLabelText(/metric/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/chart type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/date range/i)).toBeInTheDocument();
  });

  it('advanced section hidden initially; revealed on button click', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    expect(screen.queryByText(/module filter/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }));
    expect(screen.getByText(/module filter/i)).toBeInTheDocument();
  });

  it('advanced section contains module filter checkboxes and reference-line toggles', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.click(screen.getByRole('button', { name: /advanced options/i }));
    expect(screen.getByRole('checkbox', { name: /CVI/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /show target line/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /show threshold bands/i })).toBeInTheDocument();
  });

  it('save button is disabled when no metric is selected', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('save submits the correct config shape', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    fireEvent.change(screen.getByLabelText(/metric/i),     { target: { value: 'ccb-open' } });
    fireEvent.change(screen.getByLabelText(/chart type/i), { target: { value: 'area' } });
    fireEvent.change(screen.getByLabelText(/title/i),      { target: { value: 'My Chart' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledWith({
      metricId: 'ccb-open', title: 'My Chart', chartType: 'area',
      dateRange: 30, moduleFilter: [], showTarget: true, showThresholds: false,
    });
  });

  it('live preview re-renders when metricId changes', async () => {
    invoke.mockResolvedValue(CATALOG);
    render(<ChartGadgetEdit config={{}} />);
    await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
    expect(screen.getByTestId('chart-preview')).toHaveTextContent('');
    fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
    expect(screen.getByTestId('chart-preview')).toHaveTextContent('ccb-open');
  });

  describe('onSubmit prop contract', () => {
    it('prop absent → view.submit called with exact config', async () => {
      invoke.mockResolvedValue(CATALOG);
      render(<ChartGadgetEdit config={{}} />);
      await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
      fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
      fireEvent.click(screen.getByRole('button', { name: /save/i }));
      expect(submit).toHaveBeenCalledWith({
        metricId: 'ccb-open', title: '', chartType: 'auto',
        dateRange: 30, moduleFilter: [], showTarget: true, showThresholds: false,
      });
    });

    it('prop present → onSubmit(config) called, view.submit NOT called', async () => {
      invoke.mockResolvedValue(CATALOG);
      const onSubmit = vi.fn();
      render(<ChartGadgetEdit config={{}} onSubmit={onSubmit} />);
      await waitFor(() => screen.getByRole('option', { name: /open ccb changes/i }));
      fireEvent.change(screen.getByLabelText(/metric/i), { target: { value: 'ccb-open' } });
      // Button says "Apply" when onSubmit is present (fix #3 — composer context).
      fireEvent.click(screen.getByRole('button', { name: /apply/i }));
      expect(onSubmit).toHaveBeenCalledWith({
        metricId: 'ccb-open', title: '', chartType: 'auto',
        dateRange: 30, moduleFilter: [], showTarget: true, showThresholds: false,
      });
      expect(submit).not.toHaveBeenCalled();
    });
  });
});
