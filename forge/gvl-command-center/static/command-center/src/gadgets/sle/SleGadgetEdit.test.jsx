import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const submit = vi.fn();
vi.mock('@forge/bridge', () => ({ view: { submit: (...a) => submit(...a) } }));
// Stub the live-preview View so the Edit test exercises only config → view.submit (no fetch).
vi.mock('./SleGadgetView', () => ({
  SleGadgetView: ({ config }) => <div data-testid="sle-preview">{config.targetPct}/{config.targetDays}</div>,
}));

import { SleGadgetEdit } from './SleGadgetEdit';

beforeEach(() => { submit.mockReset(); });

describe('SleGadgetEdit', () => {
  it('renders title + target-% + day-budget inputs, defaulted to 85 / 14', () => {
    render(<SleGadgetEdit config={{}} />);
    expect(screen.getByLabelText(/title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/% of items/i)).toHaveValue(85);
    expect(screen.getByLabelText(/within/i)).toHaveValue(14);
  });

  it('pre-fills from an existing config', () => {
    render(<SleGadgetEdit config={{ title: 'My SLE', targetPct: 90, targetDays: 10 }} />);
    expect(screen.getByLabelText(/title/i)).toHaveValue('My SLE');
    expect(screen.getByLabelText(/% of items/i)).toHaveValue(90);
    expect(screen.getByLabelText(/within/i)).toHaveValue(10);
  });

  it('save submits the title + numeric target', () => {
    render(<SleGadgetEdit config={{}} />);
    fireEvent.change(screen.getByLabelText(/% of items/i), { target: { value: '95' } });
    fireEvent.change(screen.getByLabelText(/within/i), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'SLE' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledWith({ title: 'SLE', targetPct: 95, targetDays: 7 });
  });

  it('live preview reflects the edited target', () => {
    render(<SleGadgetEdit config={{}} />);
    expect(screen.getByTestId('sle-preview')).toHaveTextContent('85/14');
    fireEvent.change(screen.getByLabelText(/% of items/i), { target: { value: '90' } });
    expect(screen.getByTestId('sle-preview')).toHaveTextContent('90/14');
  });
});
