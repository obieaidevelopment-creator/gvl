export function riceScore({ reach, impact, confidence, effort, override } = {}) {
  let calculated = null;
  if ([reach, impact, confidence, effort].every(Number.isFinite) && effort > 0) {
    calculated = Math.round(((reach * impact * (confidence / 100)) / effort) * 10) / 10;
  }
  const effective = Number.isFinite(override) ? override : calculated;
  return { calculated, effective };
}
