/**
 * formatValue(value, opts?) — canonical number formatter for all KPI primitives.
 *
 * opts: { prefix?, suffix?, unit?, percent?: boolean, decimals?: number, abbreviate?: boolean }
 *
 * - Non-finite value → "—"
 * - percent: appends "%" (does NOT multiply; treat value as already a percentage)
 * - abbreviate: 1 decimal, trims trailing ".0"; k for ≥1 000, M for ≥1 000 000
 * - decimals: rounds to N decimal places
 * - prefix + formattedNumber + (unit||'') + (suffix? ' '+suffix : '')
 */
export function formatValue(value, opts = {}) {
  if (!Number.isFinite(value)) return '—';

  const { prefix = '', suffix, unit = '', percent = false, decimals, abbreviate = false } = opts;

  let num = value;
  let numStr;

  if (abbreviate) {
    if (Math.abs(num) >= 1_000_000) {
      const abbr = num / 1_000_000;
      numStr = _trimZero(abbr.toFixed(1)) + 'M';
    } else if (Math.abs(num) >= 1_000) {
      const abbr = num / 1_000;
      numStr = _trimZero(abbr.toFixed(1)) + 'k';
    } else {
      numStr = decimals != null ? num.toFixed(decimals) : String(num);
    }
  } else if (decimals != null) {
    numStr = num.toFixed(decimals);
  } else {
    numStr = String(num);
  }

  const core = `${prefix}${numStr}${percent ? '%' : unit}`;
  return suffix ? `${core} ${suffix}` : core;
}

function _trimZero(s) {
  // "2.0" → "2", "1.5" → "1.5"
  return s.replace(/\.0$/, '');
}
