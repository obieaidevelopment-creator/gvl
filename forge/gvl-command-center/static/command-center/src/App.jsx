import React from 'react';
import { AppFrame } from './console/AppFrame';

// The GVL Command Center console — replaces the legacy dark globalPage dashboard.
// AppFrame renders a six-section left-nav shell (Home · Dashboards&Gadgets · Metrics ·
// AI Providers · Rovo Agents · Operations), all theme-native via @atlaskit/tokens.
export default function App() {
  return <AppFrame />;
}
