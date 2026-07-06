export function storyPointsByModule(issues, fields, modules) {
  const map = Object.fromEntries(modules.map((m) => [m, { module: m, sp: 0, done: 0 }]));
  for (const i of issues) {
    const m = i.fields[fields.module]?.value;
    const sp = i.fields[fields.sp] || 0;
    if (map[m]) {
      map[m].sp += sp;
      if (i.fields.statusCategory?.key === 'done') map[m].done += sp;
    }
  }
  return Object.values(map);
}
