import React from 'react';
import { token } from '@atlaskit/tokens';

// A link-styled button for drilling into a Jira issue / filter. ADS link treatment.
export function DrilldownLink({ children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: 'transparent',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        font: 'inherit',
        fontWeight: 600,
        color: token('color.link'),
        textAlign: 'left',
      }}
    >
      {children}
    </button>
  );
}
