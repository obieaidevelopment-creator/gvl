import { formatValue } from '../../design-system';

// Map a registry unit to formatValue opts (getMetric ratios are already integers).
const UNIT_OPTS = {
  percent: { percent: true },
  days: { unit: 'd' },
  hours: { unit: 'h' },
  count: {},
  ratio: { decimals: 2 },
};

export function tileFormat(value, unit) {
  return formatValue(value, UNIT_OPTS[unit] || {});
}

const BAND_INTENT = { good: 'success', amber: 'warning', bad: 'danger' };
export function bandIntent(band) {
  return BAND_INTENT[band] || 'neutral';
}
