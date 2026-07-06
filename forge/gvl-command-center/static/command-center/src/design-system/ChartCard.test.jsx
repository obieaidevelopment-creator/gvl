import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChartCard } from './ChartCard';

describe('ChartCard', () => {
  it('renders title, caption and children when ready', () => {
    render(<ChartCard title="Lead time" caption="created → resolved"><div>BODY</div></ChartCard>);
    expect(screen.getByText('Lead time')).toBeInTheDocument();
    expect(screen.getByText('created → resolved')).toBeInTheDocument();
    expect(screen.getByText('BODY')).toBeInTheDocument();
  });

  it('shows a loading skeleton', () => {
    render(<ChartCard title="x" state="loading"><div>BODY</div></ChartCard>);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText('BODY')).not.toBeInTheDocument();
  });

  it('shows an error with retry', () => {
    render(<ChartCard title="x" error="Boom" onRetry={() => {}}><div>BODY</div></ChartCard>);
    expect(screen.getByText('Boom')).toBeInTheDocument();
    expect(screen.queryByText('BODY')).not.toBeInTheDocument();
  });

  it('shows empty message', () => {
    render(<ChartCard title="x" isEmpty emptyMessage="No data"><div>BODY</div></ChartCard>);
    expect(screen.getByText('No data')).toBeInTheDocument();
    expect(screen.queryByText('BODY')).not.toBeInTheDocument();
  });
});
