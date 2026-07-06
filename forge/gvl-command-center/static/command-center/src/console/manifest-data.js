// Static reflection of manifest.yml — gadget modules and rovo:agent entries.
// Last synced: 2026-06-30 (app v13.16.0). Update when manifest changes.

export const GADGETS = [
  {
    key: 'gvl-metric-tile',
    title: 'GVL Metric Tile',
    description:
      'A single registry metric as a themed tile with threshold colour and drill-down. ' +
      'Configure: metric, title, sparkline toggle. Handles loading, empty, and error states.',
  },
  {
    key: 'gvl-chart',
    title: 'GVL Chart',
    description:
      'Registry metric as a trend line/area or distribution bar chart, with target reference ' +
      'lines and date-range filter. Supports scalar (trend) and series (distribution) metrics.',
  },
  {
    key: 'gvl-issue-list',
    title: 'GVL Issue List',
    description:
      'JQL-driven issue list with configurable columns and a "View all" drill link into the ' +
      'Jira issue navigator.',
  },
  {
    key: 'gvl-controller',
    title: 'GVL Dashboard Filter',
    description:
      'Sets a shared module filter that scopes the module-aware GVL gadgets on the same ' +
      'dashboard. Add one per dashboard to enable cross-gadget filtering.',
  },
];

export const ROVO_AGENTS = [
  {
    key: 'gvl-breakdown',
    name: 'GVL Work Breakdown',
    description:
      'Breaks work down through the GVL hierarchy ' +
      '(Initiative → Project → Epic → Story → Tech/QA Task), human-gated. ' +
      'Proposes a breakdown first and never creates issues without explicit confirmation.',
    conversationStarters: [
      'Break an Epic into Stories',
      'Break a Story into Tech + QA Tasks',
      'Break a Project into Epics',
    ],
    actions: ['create-child-issues'],
  },
];
