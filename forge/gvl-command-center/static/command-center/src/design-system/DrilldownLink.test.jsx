import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DrilldownLink } from './DrilldownLink';

describe('DrilldownLink', () => {
  it('fires onClick when activated', () => {
    const onClick = vi.fn();
    render(<DrilldownLink onClick={onClick}>UGVL-123</DrilldownLink>);
    fireEvent.click(screen.getByRole('button', { name: 'UGVL-123' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
