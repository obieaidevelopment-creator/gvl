import React from 'react';
import { Lozenge } from './Lozenge';
import { intentColor } from './tokens';

const STATUS_MAP = {
  'on-track': { intent: 'success', text: 'On Track' },
  'behind':   { intent: 'warning', text: 'Behind' },
  'at-risk':  { intent: 'danger',  text: 'At Risk' },
};

export function PaceStatus({ status, label }) {
  const { intent, text } = STATUS_MAP[status] || { intent: 'neutral', text: status };
  const displayText = label || text;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span aria-hidden="true" style={{ color: intentColor(intent), fontSize: 10 }}>●</span>
      <Lozenge intent={intent}>{displayText}</Lozenge>
    </span>
  );
}
