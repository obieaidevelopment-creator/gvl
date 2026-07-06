import { setGlobalTheme } from '@atlaskit/tokens';

// Apply Atlassian Design System tokens in the light theme.
// The Command Center is light-only (T-035): we do not follow the viewer or
// offer a dark variant, so token() colours always resolve to their light values.
export async function initTheme() {
  await setGlobalTheme({ colorMode: 'light' });
}
