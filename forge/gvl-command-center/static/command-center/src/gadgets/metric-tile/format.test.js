import { describe, it, expect } from 'vitest';
import { tileFormat, bandIntent } from './format';

describe('tileFormat', () => {
  it('percent → integer percent (getMetric pct is integer)', () => {
    expect(tileFormat(73, 'percent')).toBe('73%');
  });
  it('days → suffixed', () => { expect(tileFormat(18, 'days')).toBe('18d'); });
  it('count → plain', () => { expect(tileFormat(3, 'count')).toBe('3'); });
  it('non-finite → em dash', () => { expect(tileFormat(null, 'count')).toBe('—'); });
});

describe('bandIntent', () => {
  it('maps bands to KpiStat intents', () => {
    expect(bandIntent('good')).toBe('success');
    expect(bandIntent('amber')).toBe('warning');
    expect(bandIntent('bad')).toBe('danger');
    expect(bandIntent(null)).toBe('neutral');
  });
});
