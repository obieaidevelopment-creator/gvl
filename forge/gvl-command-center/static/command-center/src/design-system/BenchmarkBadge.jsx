import React from 'react';
import { Lozenge } from './Lozenge';

const TIER_INTENT = {
  elite: 'success',
  high: 'link',
  medium: 'warning',
  low: 'danger',
};

function capitalise(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function BenchmarkBadge({ tier, label }) {
  const intent = TIER_INTENT[tier] || 'neutral';
  const text = label || capitalise(tier);
  return <Lozenge intent={intent}>{text}</Lozenge>;
}
