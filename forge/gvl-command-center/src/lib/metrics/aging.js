const BUCKETS = ['<7d', '7–14d', '14–30d', '30d+'];

function bucketFor(ageDays) {
  if (ageDays < 7) return '<7d';
  if (ageDays < 14) return '7–14d';
  if (ageDays < 30) return '14–30d';
  return '30d+';
}

export function agingWip(issues, nowMs) {
  const counts = Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  for (const i of issues) {
    const d = i.fields.statuscategorychangedate;
    if (!d) continue;
    const ageDays = Math.floor((nowMs - Date.parse(d)) / 86400000);
    counts[bucketFor(ageDays)] += 1;
  }
  return BUCKETS.map((b) => ({ bucket: b, count: counts[b] }));
}
