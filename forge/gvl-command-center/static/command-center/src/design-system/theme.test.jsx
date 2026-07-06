import { describe, it, expect, vi, beforeEach } from 'vitest';

const setGlobalTheme = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@atlaskit/tokens', () => ({ setGlobalTheme }));

import { initTheme } from './theme';

describe('initTheme', () => {
  beforeEach(() => setGlobalTheme.mockClear());

  it('applies the atlassian tokens in light colour mode', async () => {
    await initTheme();
    expect(setGlobalTheme).toHaveBeenCalledWith({ colorMode: 'light' });
  });
});
