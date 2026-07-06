// AbandonedGadgetEdit — behavioral test for the onSubmit prop contract.
// NOTE: This component was the ONE non-mechanical change in Step A (T-040 stage ②).
// All other *GadgetEdit files called view.submit before this refactor; AbandonedGadgetEdit
// previously had `onSubmit && onSubmit({title})` with NO view.submit fallback (i.e. when
// onSubmit was absent, clicking Save was a no-op). Step A adds the view.submit fallback to
// honour the "prop absent → view.submit(config)" contract. This test guards that change.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const submit = vi.fn();
vi.mock('@forge/bridge', () => ({ view: { submit: (...a) => submit(...a) } }));

import { AbandonedGadgetEdit } from './AbandonedGadgetEdit';

beforeEach(() => { submit.mockReset(); });

describe('AbandonedGadgetEdit — onSubmit prop contract', () => {
  it('prop absent → view.submit called with {title} on form submit', () => {
    render(<AbandonedGadgetEdit config={{}} />);
    fireEvent.change(screen.getByLabelText(/gadget title/i), { target: { value: 'My Abandoned' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledWith({ title: 'My Abandoned' });
  });

  it('prop absent, empty title → view.submit called with {title: ""}', () => {
    render(<AbandonedGadgetEdit config={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledWith({ title: '' });
  });

  it('prop present → onSubmit(config) called, view.submit NOT called', () => {
    const onSubmit = vi.fn();
    render(<AbandonedGadgetEdit config={{}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/gadget title/i), { target: { value: 'Handled' } });
    // Button says "Apply" when onSubmit is present (fix #3 — composer context).
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onSubmit).toHaveBeenCalledWith({ title: 'Handled' });
    expect(submit).not.toHaveBeenCalled();
  });
});
