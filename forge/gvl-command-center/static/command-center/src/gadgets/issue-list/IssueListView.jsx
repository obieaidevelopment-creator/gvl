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

  const showStatus   = fields.includes('status');
  const showAssignee = fields.includes('assignee');

  const items = issues.map(issue => {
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
      secondary: showAssignee ? (issue.assignee || '—') : undefined,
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
