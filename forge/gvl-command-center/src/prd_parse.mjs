// Pure, deterministic PRD-text parser. No network, no Forge deps — Node-testable.
export const SECTION_NAMES = [
  'Overview', 'Objective', 'Problem Statement', 'Goals & Success Metrics', 'Goal',
  'Success Metrics', 'Target Users', 'User Stories', 'Functional Requirements',
  'Non-Functional Requirements', 'Dependencies', 'Assumptions', 'Out of Scope',
  'Open Questions',
];
const NAMESET = new Set(SECTION_NAMES.map((s) => s.toLowerCase()));

export function splitSections(text) {
  const out = new Map();
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (NAMESET.has(line.toLowerCase())) { cur = line; out.set(cur, []); continue; }
    if (cur && line) out.get(cur).push(line);
  }
  return out;
}

const get = (m, name) => {
  const k = [...m.keys()].find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? m.get(k) : [];
};

export function parsePrd(text) {
  const m = splitSections(text);
  const objective = get(m, 'Objective').join(' ');
  const problem = get(m, 'Problem Statement').join(' ');
  const goals = [...get(m, 'Goals & Success Metrics'), ...get(m, 'Goal')].join(' ');
  const functional = get(m, 'Functional Requirements');
  const nonFunctional = get(m, 'Non-Functional Requirements');
  // Description = Objective + Problem; Goals go to their own field (see prd.js).
  const summaryText = [objective, problem].filter(Boolean).join('\n\n');
  const acceptanceItems = requirementItems(functional, nonFunctional);
  const acceptanceCriteria = buildAcceptanceCriteria(functional, nonFunctional);
  return { objective, problem, goals, functional, nonFunctional, summaryText, acceptanceItems, acceptanceCriteria };
}

export function requirementItems(functional, nonFunctional) {
  // Strip leading bullet/number markers, then keep lines that read like requirement
  // sentences. Real PRDs use "* " bullets and Title-Case sub-headings; a requirement
  // contains a word that starts lowercase (e.g. "must"), whereas a sub-heading
  // ("Import Status & Error Reporting") is fully Title-Case and is dropped.
  const stripBullet = (l) => l.replace(/^\s*(?:[*\-•·]|\d+\.)\s+/, '').trim();
  const isRequirement = (l) => l.length > 8 && /\s/.test(l) && /\b[a-z]/.test(l);
  return [...functional, ...nonFunctional].map(stripBullet).filter(isRequirement);
}

export function buildAcceptanceCriteria(functional, nonFunctional) {
  return requirementItems(functional, nonFunctional).map((l) => `- [ ] ${l}`).join('\n');
}

export function toAdf(text) {
  const paras = String(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // Empty input -> a single EMPTY paragraph (a {text:''} node is invalid ADF and Jira rejects it).
  if (!paras.length) return { type: 'doc', version: 1, content: [{ type: 'paragraph' }] };
  return {
    type: 'doc', version: 1,
    content: paras.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
  };
}
