import React from 'react';
import { createRoot } from 'react-dom/client';
import { token } from '@atlaskit/tokens';
import { initTheme } from './design-system';
import App from './App';
import './base.css';
import './theme-attrs.js';

// Force the ADS light-theme page ground (elevation.surface.sunken) via token()
// so the console reads as a first-class part of Jira Cloud. Applied at module
// scope so it survives a theme-init rejection (see the try/finally below).
document.body.style.background = token('elevation.surface.sunken');

// Initialize ADS tokens (light theme) before first render, so all token() calls
// in App and its subtree resolve against the Jira theme.
// try/finally: a theme-init rejection must NOT blank the whole app — render regardless
// (tokens then fall back to their default light values rather than nothing rendering).
async function start() {
  try {
    await initTheme();
  } finally {
    createRoot(document.getElementById('root')).render(<App />);
  }
}
start();
