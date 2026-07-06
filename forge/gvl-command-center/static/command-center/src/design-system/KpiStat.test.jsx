import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KpiStat } from './KpiStat';

describe('KpiStat', () => {
  it('renders value, label, sub and delta', () => {
    render(<KpiStat value="92%" label="SOC2 Coverage" sub="46/50" delta={{ dir: 'up', text: '+3pt' }} intent="success" />);
    expect(screen.getByText('92%')).toBeInTheDocument();
    expect(screen.getByText('SOC2 Coverage')).toBeInTheDocument();
    expect(screen.getByText('46/50')).toBeInTheDocument();
    expect(screen.getByText('+3pt')).toBeInTheDocument();
    expect(screen.getByText('increase')).toBeInTheDocument();
  });

  it('renders without optional props', () => {
    render(<KpiStat value="7d" label="Lead time" />);
    expect(screen.getByText('7d')).toBeInTheDocument();
    expect(screen.getByText('Lead time')).toBeInTheDocument();
  });
});
