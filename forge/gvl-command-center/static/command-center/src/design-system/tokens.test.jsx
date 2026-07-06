import { describe, it, expect } from 'vitest';
import { chartPalette, intentColor, surface } from './tokens';

describe('tokens', () => {
  it('chartPalette is token var() strings, never raw hex', () => {
    expect(chartPalette.length).toBeGreaterThanOrEqual(5);
    for (const c of chartPalette) {
      expect(c.startsWith('var(')).toBe(true);
      expect(c).not.toMatch(/#[0-9a-f]{3,6}/i);
    }
  });

  it('intentColor maps semantic intents to token strings', () => {
    for (const intent of ['success', 'warning', 'danger', 'neutral', 'link']) {
      expect(intentColor(intent).startsWith('var(')).toBe(true);
    }
  });

  it('surface exposes card/text/subtext/border/link token strings', () => {
    for (const key of ['card', 'text', 'subtext', 'border', 'link']) {
      expect(surface[key].startsWith('var(')).toBe(true);
    }
  });
});
