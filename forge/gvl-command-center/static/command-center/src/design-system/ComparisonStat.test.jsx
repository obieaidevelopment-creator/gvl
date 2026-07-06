import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComparisonStat } from './ComparisonStat';
import { intentColor } from './tokens';

describe('ComparisonStat', () => {
  it('renders the value and label', () => {
    render(<ComparisonStat value={92} label="Coverage" />);
    expect(screen.getByText('92')).toBeInTheDocument();
    expect(screen.getByText('Coverage')).toBeInTheDocument();
  });

  it('renders optional sub text', () => {
    render(<ComparisonStat value={92} label="Coverage" sub="46/50 controls" />);
    expect(screen.getByText('46/50 controls')).toBeInTheDocument();
  });

  it('shows computed variance % and "vs target" label for a target chip', () => {
    // value=110, target=100 → ((110-100)/100)*100 = +10.0%
    render(
      <ComparisonStat
        value={110}
        label="Score"
        comparisons={[{ kind: 'target', value: 100 }]}
      />
    );
    expect(screen.getByText(/10\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/vs target/i)).toBeInTheDocument();
  });

  it('with goodWhen lower, a decrease chip is success-coloured', () => {
    // value=80, cmp=100 → value < cmp → decrease. goodWhen:lower → success
    const { container } = render(
      <ComparisonStat
        value={80}
        label="Bug count"
        comparisons={[{ kind: 'previous', value: 100, goodWhen: 'lower' }]}
      />
    );
    const chip = container.querySelector('[data-testid="cmp-chip"]');
    expect(chip.style.color).toBe(intentColor('success'));
  });

  it('with goodWhen higher (default), an increase chip is success-coloured', () => {
    // value=110, cmp=100 → increase. goodWhen:higher → success
    const { container } = render(
      <ComparisonStat
        value={110}
        label="Score"
        comparisons={[{ kind: 'target', value: 100, goodWhen: 'higher' }]}
      />
    );
    const chip = container.querySelector('[data-testid="cmp-chip"]');
    expect(chip.style.color).toBe(intentColor('success'));
  });

  it('with goodWhen higher (default), a decrease chip is danger-coloured', () => {
    // value=80, cmp=100 → decrease. goodWhen:higher → danger
    const { container } = render(
      <ComparisonStat
        value={80}
        label="Score"
        comparisons={[{ kind: 'target', value: 100 }]}
      />
    );
    const chip = container.querySelector('[data-testid="cmp-chip"]');
    expect(chip.style.color).toBe(intentColor('danger'));
  });

  it('has a visually-hidden screen-reader direction word', () => {
    render(
      <ComparisonStat
        value={110}
        label="Score"
        comparisons={[{ kind: 'target', value: 100 }]}
      />
    );
    // "increase" or "decrease" must be in the DOM for screen readers
    expect(screen.getByText('increase')).toBeInTheDocument();
  });

  it('equal value vs comparison renders "no change" sr-word and no down-arrow', () => {
    render(
      <ComparisonStat
        value={100}
        label="Score"
        comparisons={[{ kind: 'target', value: 100 }]}
      />
    );
    expect(screen.getByText('no change')).toBeInTheDocument();
    expect(screen.queryByText('▼')).toBeNull();
  });

  it('shows em-dash when comparison base is zero', () => {
    render(
      <ComparisonStat
        value={50}
        label="Score"
        comparisons={[{ kind: 'baseline', value: 0 }]}
      />
    );
    // should show "—" not "Infinity" or "NaN"
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Infinity/)).toBeNull();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it('shows em-dash when comparison value is non-finite', () => {
    render(
      <ComparisonStat
        value={50}
        label="Score"
        comparisons={[{ kind: 'baseline', value: Infinity }]}
      />
    );
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });
});
