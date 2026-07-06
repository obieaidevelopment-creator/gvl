import React from 'react';
import { token } from '@atlaskit/tokens';
import { intentColor } from './tokens';

// Filled lozenge — mockup `.loz`: uppercase 11px/700, radius 3, padding 2×6, on a
// background+text token pair. The intent enum (success | warning | danger | neutral | link)
// is mapped onto the mockup's success / caution / danger / neutral / info variants —
// `warning` drives the caution (orange) treatment, and `info`/`link` use the information pair.
// Every colour comes from token(), never a hardcoded hex.
const LOZ_BG = {
  success: token('color.background.success'),
  warning: token('color.background.warning'),
  danger: token('color.background.danger'),
  neutral: token('color.background.neutral'),
  info: token('color.background.information'),
  link: token('color.background.information'),
};

// Text colour overrides where the intent enum lacks a match in intentColor():
// `info` resolves to the information text token; everything else uses intentColor().
const LOZ_FG = {
  info: token('color.text.information'),
};

export function Lozenge({ children, intent = 'neutral' }) {
  const backgroundColor = LOZ_BG[intent] || token('color.background.neutral');
  const color = LOZ_FG[intent] || intentColor(intent);
  return (
    <span
      style={{
        display: 'inline-block',
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.4,
        textTransform: 'uppercase',
        letterSpacing: '0.02em',
        color,
        backgroundColor,
        borderRadius: 3,
        padding: '2px 6px',
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {children}
    </span>
  );
}
