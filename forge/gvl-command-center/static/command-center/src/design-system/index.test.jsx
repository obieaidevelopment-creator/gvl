import { describe, it, expect } from 'vitest';
import * as ds from './index';

describe('design-system barrel', () => {
  it('exports every primitive + helper', () => {
    for (const name of [
      'initTheme', 'chartPalette', 'intentColor', 'surface',
      'Skeleton', 'EmptyState', 'ErrorState', 'Lozenge', 'DrilldownLink',
      'KpiStat', 'ProgressRing', 'ChartCard', 'DataList',
      'formatValue', 'ProgressBar', 'ComparisonStat', 'StatGrid', 'BenchmarkBadge',
      'TrendSparkline', 'GaugeTile', 'BulletChart', 'RatioTile', 'MiniBar', 'PaceStatus',
    ]) {
      expect(ds[name], `missing export: ${name}`).toBeDefined();
    }
  });
});
