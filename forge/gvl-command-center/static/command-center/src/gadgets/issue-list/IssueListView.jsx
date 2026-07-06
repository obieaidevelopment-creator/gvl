import React from 'react';
import { router } from '@forge/bridge';
import { ChartCard, DataList, Lozenge, DrilldownLink } from '../../design-system';
import { GadgetFrame } from '../shared/GadgetFrame';
import { useIssues } from '../shared/useIssues';

function statusIntent(category) {
  if (category === 'done') return 'success';
  if (category === 'indeterminate') return 'warning';
  return 'neutral';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Format a Jira 'YYYY-MM-DD' due date as 'Jul 10' by slicing the ISO parts — no Date object, so
// no timezone shift can push the day across a boundary. Falls back to the raw value on any
// unexpected shape.
function fmtDueDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return String(iso);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`;
}

export function IssueListView({ config }) {
  const jql        = config && config.jql;
  const fields     = (config && config.fields) || ['summary', 'status', 'assignee'];
  const maxResults = (config && config.maxResults) || 10;
  const title      = (config && config.title && config.title.trim()) || 'Issues';
  // T-044: optional scoreField — when set, display numeric value per row and include
  // it in the fetch so the backend resolves it. Absent → byte-identical existing render.
  const scoreField = (config && config.scoreField) || null;
  const fetchFields = scoreField ? [...fields, scoreField] : fields;
  // T-044: optional subtitle → ChartCard caption (e.g. RICE "fill your inputs" note)
  const subtitle   = (config && config.subtitle) || undefined;

  const { loading, issues, total, error } = useIssues({ jql, fields: fetchFields, maxResults });

  if (!jql || !String(jql).trim()) {
    return <GadgetFrame empty emptyMessage="Configure a JQL query in gadget settings." />;
  }
  if (loading) return <GadgetFrame loading />;
  if (error)   return <GadgetFrame error={error} />;

  const showStatus     = fields.includes('status');
  const showAssignee   = fields.includes('assignee');
  // T-043 F-4b: the CCB/extended columns the backend already returns are now rendered. Each is
  // surfaced only when selected; they compose into the same secondary meta line as assignee.
  const showPriority   = fields.includes('priority');
  const showDueDate    = fields.includes('duedate');
  const showResolution = fields.includes('resolution');

  const items = issues.map(issue => {
    // Compose the secondary meta line from the selected extended columns. Assignee keeps its
    // "—" placeholder when selected-but-empty; the others are simply omitted when they have no
    // value, so a row shows only the fields that actually carry data.
    const metaParts = [];
    if (showAssignee)   metaParts.push(issue.assignee || '—');
    if (showPriority && issue.priority)   metaParts.push(issue.priority);
    if (showDueDate && issue.duedate)     metaParts.push(`Due ${fmtDueDate(issue.duedate)}`);
    if (showResolution && issue.resolution) metaParts.push(issue.resolution);
    const secondary = metaParts.length ? metaParts.join(' · ') : undefined;
    const statusBadge = showStatus && issue.status
      ? <Lozenge key="status" intent={statusIntent(issue.status.category)}>{issue.status.name}</Lozenge>
      : null;
    // T-044: scoreField — null/undefined → "—" (honest empty); 0 → "0" (not "—").
    // Use data-testid keyed by issue.key for reliable test targeting.
    const scoreBadge = scoreField != null
      ? (
        <strong
          key="score"
          data-testid={`issue-score-${issue.key}`}
          style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', minWidth: 32, textAlign: 'right' }}
        >
          {issue[scoreField] == null ? '—' : issue[scoreField]}
        </strong>
      )
      : null;
    const badgeParts = [statusBadge, scoreBadge].filter(Boolean);
    const badge = badgeParts.length === 0
      ? undefined
      : badgeParts.length === 1
        ? badgeParts[0]
        : <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{badgeParts}</span>;

    return {
      key: issue.key,
      primary: `${issue.key}  ${issue.summary}`,
      secondary,
      badge,
      onDrill: () => router.open(`/browse/${issue.key}`),
    };
  });

  const viewAllAction = (
    <DrilldownLink onClick={() => router.open(`/issues/?jql=${encodeURIComponent(jql)}`)}>
      View all ({total}) →
    </DrilldownLink>
  );

  return (
    <ChartCard title={title} caption={subtitle} actions={viewAllAction} isEmpty={issues.length === 0} emptyMessage="No issues match this query.">
      <DataList items={items} />
    </ChartCard>
  );
}
