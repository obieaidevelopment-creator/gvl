import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataList } from './DataList';

describe('DataList', () => {
  it('renders rows with primary + secondary text', () => {
    render(<DataList items={[{ key: 'a', primary: 'UGVL-1 Fix login', secondary: '+5d' }]} />);
    expect(screen.getByText('UGVL-1 Fix login')).toBeInTheDocument();
    expect(screen.getByText('+5d')).toBeInTheDocument();
  });

  it('fires onDrill for a row link', () => {
    const onDrill = vi.fn();
    render(<DataList items={[{ key: 'a', primary: 'UGVL-1', onDrill }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'UGVL-1' }));
    expect(onDrill).toHaveBeenCalledTimes(1);
  });

  it('renders an empty state when there are no items', () => {
    render(<DataList items={[]} emptyMessage="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('renders a badge node when provided and removes trailing divider', () => {
    render(
      <DataList
        items={[
          { key: 'a', primary: 'UGVL-1', secondary: '3d', badge: <span>+5d</span> },
          { key: 'b', primary: 'UGVL-2', secondary: '1d' },
        ]}
      />
    );
    expect(screen.getByText('+5d')).toBeInTheDocument();
    const listItems = document.querySelectorAll('li');
    expect(listItems).toHaveLength(2);
    // Non-last row has a solid divider; last row does not
    const firstStyle = listItems[0].getAttribute('style') || '';
    const lastStyle = listItems[listItems.length - 1].getAttribute('style') || '';
    expect(firstStyle).toContain('1px solid');
    expect(lastStyle).not.toContain('1px solid');
  });
});
