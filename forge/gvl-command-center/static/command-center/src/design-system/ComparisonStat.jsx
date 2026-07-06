import React from 'react';
import { token } from '@atlaskit/tokens';
import { surface, intentColor } from './tokens';
import { formatValue } from './format';

const SUBTLEST = token('color.text.subtlest');
const CARD_SHADOW = token('elevation.shadow.raised');

const KIND_LABEL = {
  target: 'vs target',
  previous: 'vs prev',
  baseline: 'vs baseline',
};

// Visually-hidden utility — mirrors KpiStat pattern
const srOnly = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

function ComparisonChip({ mainValue, cmp }) {
  const { kind, value: cmpValue, goodWhen = 'higher' } = cmp;

  // Guard: non-finite or zero base → show em-dash
  if (!Number.isFinite(cmpValue) || cmpValue === 0) {
    return (
      <span
        data-testid="cmp-chip"
        style={{ fontSize: 12, color: intentColor('neutral'), marginRight: 8 }}
      >
        <span aria-hidden="true">— </span>
        <span style={{ fontSize: 11, color: surface.subtext }}>{KIND_LABEL[kind] || kind}</span>
      </span>
    );
  }

  const rawPct = ((mainValue - cmpValue) / cmpValue) * 100;
  const isIncrease = mainValue > cmpValue;
  const isDecrease = mainValue < cmpValue;

  // Determine success/danger from goodWhen
  let chipIntent;
  if (isIncrease) {
    chipIntent = goodWhen === 'higher' ? 'success' : 'danger';
  } else if (isDecrease) {
    chipIntent = goodWhen === 'lower' ? 'success' : 'danger';
  } else {
    chipIntent = 'neutral';
  }

  const arrow = isIncrease ? '▲' : isDecrease ? '▼' : '→';
  const dirWord = isIncrease ? 'increase' : isDecrease ? 'decrease' : 'no change';
  const pctText = `${rawPct >= 0 ? '+' : ''}${rawPct.toFixed(1)}%`;

  return (
    <span
      data-testid="cmp-chip"
      style={{ fontSize: 12, fontWeight: 700, color: intentColor(chipIntent), marginRight: 8 }}
    >
      <span aria-hidden="true">{arrow} </span>
      <span style={srOnly}>{dirWord}</span>
      {pctText}
      {' '}
      <span style={{ fontSize: 11, fontWeight: 400, color: surface.subtext }}>
        {KIND_LABEL[kind] || kind}
      </span>
    </span>
  );
}

export function ComparisonStat({ value, label, sub, unit, comparisons = [] }) {
  return (
    <div
      style={{
        background: surface.card,
        border: `1px solid ${surface.border}`,
        borderRadius: 8,
        padding: '14px 16px',
        boxShadow: CARD_SHADOW,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: SUBTLEST }}>
        {label}
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, color: surface.text, marginTop: 6, letterSpacing: '-0.01em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>
        {formatValue(value, { unit })}
      </div>
      {sub && (
        <div style={{ color: surface.subtext, fontSize: 12, marginTop: 2 }}>{sub}</div>
      )}
      {comparisons.length > 0 && (
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {comparisons.map((cmp, i) => (
            <ComparisonChip key={i} mainValue={value} cmp={cmp} />
          ))}
        </div>
      )}
    </div>
  );
}
