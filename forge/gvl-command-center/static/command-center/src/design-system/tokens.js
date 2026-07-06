import { token } from '@atlaskit/tokens';

// Categorical series palette — bold chart tokens have light- and dark-safe variants.
export const chartPalette = [
  token('color.chart.blue.bold'),
  token('color.chart.green.bold'),
  token('color.chart.purple.bold'),
  token('color.chart.orange.bold'),
  token('color.chart.teal.bold'),
  token('color.chart.magenta.bold'),
];

const INTENT = {
  success: token('color.text.success'),
  warning: token('color.text.warning'),
  danger: token('color.text.danger'),
  neutral: token('color.text.subtle'),
  link: token('color.link'),
};

export function intentColor(intent) {
  return INTENT[intent] || INTENT.neutral;
}

export const surface = {
  card: token('elevation.surface.raised'),
  text: token('color.text'),
  subtext: token('color.text.subtle'),
  border: token('color.border'),
  link: token('color.link'),
};
