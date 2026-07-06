export function timeInStatus(histories, createdMs, endMs, startStatus) {
  const transitions = histories
    .flatMap((h) => (h.items || [])
      .filter((it) => it.field === 'status')
      .map((it) => ({ at: Date.parse(h.created), to: it.toString })))
    .sort((a, b) => a.at - b.at);

  const out = {};
  const addDays = (status, fromMs, toMs) => {
    const d = Math.round((toMs - fromMs) / 86400000);
    out[status] = (out[status] || 0) + d;
  };

  let curStatus = startStatus;
  let curStart = createdMs;
  for (const tr of transitions) {
    addDays(curStatus, curStart, tr.at);
    curStatus = tr.to;
    curStart = tr.at;
  }
  addDays(curStatus, curStart, endMs);
  return out;
}
