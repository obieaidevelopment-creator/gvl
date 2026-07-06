import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GadgetFrame } from './GadgetFrame';

describe('GadgetFrame', () => {
  it('shows a loading skeleton', () => {
    render(<GadgetFrame loading>child</GadgetFrame>);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText('child')).not.toBeInTheDocument();
  });
  it('shows an error with the message', () => {
    render(<GadgetFrame error="boom">child</GadgetFrame>);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
  });
  it('shows the empty message when empty', () => {
    render(<GadgetFrame empty emptyMessage="Pick a metric">child</GadgetFrame>);
    expect(screen.getByText('Pick a metric')).toBeInTheDocument();
  });
  it('renders children when not loading/error/empty', () => {
    render(<GadgetFrame>child</GadgetFrame>);
    expect(screen.getByText('child')).toBeInTheDocument();
  });
});
