// Pure transforms for the Hours flagship gadget — no @forge/* imports. Hours come from the
// native worklog timespent (D-004); the per-person split is the D-006 individual level.

// Total logged hours (Dev + QA) for the KPI hero. Null-honouring (T-027/029/030): if either
// team total is null (a failed/absent read) the sum is UNKNOWN → null, never a fabricated 0.
// The View formats null → "—" via formatValue; a real 0 stays 0.
export function totalHours(data) {
  const dev = data == null ? null : data.devTotal;
  const qa = data == null ? null : data.qaTotal;
  if (dev == null || qa == null) return null;
  return dev + qa;
}

// Dev / QA team-total stat tiles (the Total is promoted to the hero, so it is not repeated here).
// Null-honouring: a null total renders "—", never "0h"; a genuine 0 renders "0h".
export function teamTiles(data) {
  const dev = data == null ? null : data.devTotal;
  const qa = data == null ? null : data.qaTotal;
  const h = (v) => (v == null ? '—' : `${v}h`);
  return [
    { value: h(dev), label: 'Dev hours' },
    { value: h(qa), label: 'QA hours' },
  ];
}

// Per-person dev/qa hours rows for the grouped bar chart (already top-12, sorted, from the resolver).
export function personBars(byPerson) {
  return (byPerson || []).map((p) => ({ name: p.name, dev: p.dev, qa: p.qa }));
}
