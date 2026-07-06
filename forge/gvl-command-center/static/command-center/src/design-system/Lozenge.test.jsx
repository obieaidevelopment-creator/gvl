import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { token } from '@atlaskit/tokens';
import { Lozenge } from './Lozenge';
import { intentColor } from './tokens';

describe('Lozenge', () => {
  it('renders its text label', () => {
    render(<Lozenge intent="success">On track</Lozenge>);
    expect(screen.getByText('On track')).toBeInTheDocument();
  });

  it('renders link intent text and applies the link token color', () => {
    render(<Lozenge intent="link">In Progress</Lozenge>);
    const el = screen.getByText('In Progress');
    expect(el).toBeInTheDocument();
    expect(el.style.color).toBe(intentColor('link'));
  });

  it('info intent uses the information text token', () => {
    render(<Lozenge intent="info">FYI</Lozenge>);
    expect(screen.getByText('FYI').style.color).toBe(token('color.text.information'));
  });
});
