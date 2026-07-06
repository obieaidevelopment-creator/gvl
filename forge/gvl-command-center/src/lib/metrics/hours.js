export function hoursByPerson(techIssues, qaIssues) {
  const per = {};
  const add = (issues, key) => {
    for (const i of issues) {
      const name = i.fields.assignee ? i.fields.assignee.displayName : 'Unassigned';
      per[name] = per[name] || { name, dev: 0, qa: 0 };
      per[name][key] += (i.fields.timespent || 0) / 3600;
    }
  };
  add(techIssues, 'dev');
  add(qaIssues, 'qa');
  const byPerson = Object.values(per)
    .map((p) => ({ name: p.name, dev: Math.round(p.dev), qa: Math.round(p.qa) }))
    .sort((a, b) => (b.dev + b.qa) - (a.dev + a.qa))
    .slice(0, 12);
  const sum = (issues) => Math.round(issues.reduce((s, i) => s + (i.fields.timespent || 0) / 3600, 0));
  return { devTotal: sum(techIssues), qaTotal: sum(qaIssues), byPerson };
}
