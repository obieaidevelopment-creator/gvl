import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GaugeTile } from './GaugeTile';
import { intentColor } from './tokens';

describe('GaugeTile', () => {
  it('has role img with aria-label containing value and max', () => {
    render(<GaugeTile value={75} max={100} label="velocity" />);
    expect(screen.getByRole('img')).toHaveAttribute(
      'aria-label',
      'velocity: 75 of 100',
    );
  });

  it('inner svg is aria-hidden', () => {
    const { container } = render(
      <GaugeTile value={50} max={100} label="x" />,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders <path> arc elements (halfDonut default)', () => {
    const { container } = render(
      <GaugeTile value={50} max={100} label="x" />,
    );
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  it('needle variant renders a <line> element', () => {
    const { container } = render(
      <GaugeTile value={50} max={100} label="x" variant="needle" />,
    );
    expect(container.querySelector('line')).not.toBeNull();
  });

  it('radial variant renders <path> arc(s)', () => {
    const { container } = render(
      <GaugeTile value={60} max={100} label="x" variant="radial" />,
    );
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  it('zones produce ≥2 path segments with distinct stroke colours', () => {
    const zones = [
      { upTo: 33, intent: 'danger' },
      { upTo: 66, intent: 'warning' },
      { upTo: 100, intent: 'success' },
    ];
    const { container } = render(
      <GaugeTile value={50} max={100} label="x" zones={zones} />,
    );
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBeGreaterThanOrEqual(2);
    const strokes = new Set(
      Array.from(paths).map((p) => p.getAttribute('stroke')),
    );
    expect(strokes.size).toBeGreaterThanOrEqual(2);
  });

  it('renders formatValue text in centre', () => {
    render(<GaugeTile value={42} max={100} label="score" />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('value above max clamps — wrapper still renders and value-marker at boundary', () => {
    const zones = [{ upTo: 50, intent: 'warning' }, { upTo: 100, intent: 'success' }];
    const { container } = render(<GaugeTile value={150} max={100} label="over" zones={zones} />);
    expect(screen.getByRole('img')).toBeInTheDocument();
    // value clamped to 100% — marker must still render at the boundary position
    expect(container.querySelector('[data-testid="gt-value-marker"]')).not.toBeNull();
  });

  it('value below min clamps — wrapper still renders', () => {
    render(<GaugeTile value={-10} min={0} max={100} label="under" />);
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('with zones and halfDonut variant, renders a value-marker at the value position', () => {
    const zones = [
      { upTo: 50, intent: 'danger' },
      { upTo: 100, intent: 'success' },
    ];
    const { container } = render(
      <GaugeTile value={75} max={100} label="score" zones={zones} variant="halfDonut" />,
    );
    expect(container.querySelector('[data-testid="gt-value-marker"]')).not.toBeNull();
  });

  it('renders target tick (a circle or line) when target is provided', () => {
    const { container } = render(
      <GaugeTile value={50} max={100} target={80} label="x" />,
    );
    // target tick can be a circle or line data-testid="gt-target"
    expect(container.querySelector('[data-testid="gt-target"]')).not.toBeNull();
  });

  it('null value renders "No data" — no value-marker and no coloured zone bands (honest §0.3)', () => {
    const zones = [
      { upTo: 50, intent: 'danger' },
      { upTo: 100, intent: 'success' },
    ];
    const { container } = render(
      <GaugeTile value={null} max={100} label="attainment" zones={zones} />,
    );
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getByText('No data')).toBeInTheDocument();
    // No value-marker when there is no value…
    expect(container.querySelector('[data-testid="gt-value-marker"]')).toBeNull();
    // …and no false zone bands: only the neutral track arc renders (a single <path>),
    // never the 2 coloured zone segments this input would otherwise produce.
    expect(container.querySelectorAll('path').length).toBe(1);
  });
});
