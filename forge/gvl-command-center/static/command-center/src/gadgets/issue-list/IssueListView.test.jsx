import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

const mockUseIssues = vi.fn();
vi.mock('../shared/useIssues', () => ({ useIssues: (...a) => mockUseIssues(...a) }));

const mockRouterOpen = vi.fn();
vi.mock('@forge/bridge', () => ({ router: { open: (...a) => mockRouterOpen(...a) } }));

import { IssueListView } from './IssueListView';

const EMPTY_STATE  = { loading: false, issues: [], total: 0, error: null };
const LOADING_STATE = { loading: true,  issues: [], total: 0, error: null };

const ISSUES = [
  { key: 'UGVL-1', summary: 'Fix login bug',
    status: { name: 'In Progress', category: 'indeterminate' }, assignee: 'Alice', priority: 'High', issuetype: 'Story' },
  { key: 'UGVL-2', summary: 'Add dashboard widget',
    status: { name: 'Done', category: 'done' }, assignee: 'Bob', priority: 'Medium', issuetype: 'Story' },
];

// Issues with RICE score field — for T-044 scoreField tests
const ISSUES_WITH_RICE = [
  {
    key: 'UGVL-10', summary: 'Project Alpha',
    status: { name: 'In Progress', category: 'indeterminate' }, assignee: 'Alice',
    customfield_11021: 1500,
  },
  {
    key: 'UGVL-11', summary: 'Project Beta',
    status: { name: 'Done', category: 'done' }, assignee: 'Bob',
    customfield_11021: null,   // null score → honest empty "—"
  },
];

beforeEach(() => { mockUseIssues.mockReset(); mockRouterOpen.mockReset(); });

describe('IssueListView', () => {
  it('shows empty state with configure message when jql is not set', () => {
    mockUseIssues.mockReturnValue(EMPTY_STATE);
    render(<IssueListView config={{}} />);
    expect(screen.getByText(/configure a jql query/i)).toBeInTheDocument();
  });

  it('shows loading skeleton when useIssues is loading', () => {
    mockUseIssues.mockReturnValue(LOADING_STATE);
    render(<IssueListView config={{ jql: 'project = UGVL' }} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows error when useIssues returns an error', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: [], total: 0, error: 'JQL syntax error' });
    render(<IssueListView config={{ jql: 'project = !!!' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('JQL syntax error');
  });

  it('renders issue key and summary for each issue', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status', 'assignee'] }} />);
    expect(screen.getByText(/UGVL-1/)).toBeInTheDocument();
    expect(screen.getByText(/Fix login bug/)).toBeInTheDocument();
    expect(screen.getByText(/UGVL-2/)).toBeInTheDocument();
  });

  it('renders status lozenges when status is in fields', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status'] }} />);
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
  });

  it('renders assignee as secondary text when assignee is in fields', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status', 'assignee'] }} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('renders priority, due date, and resolution in the meta line when selected (T-043 F-4b)', () => {
    const extended = [
      { key: 'UGVL-5', summary: 'Ship release',
        status: { name: 'Done', category: 'done' }, assignee: 'Alice',
        priority: 'High', duedate: '2026-07-10', resolution: 'Fixed' },
    ];
    mockUseIssues.mockReturnValue({ loading: false, issues: extended, total: 1, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status', 'assignee', 'priority', 'duedate', 'resolution'] }} />);
    // All three extended values appear on the same secondary line, alongside the assignee.
    expect(screen.getByText(/Alice · High · Due Jul 10 · Fixed/)).toBeInTheDocument();
  });

  it('omits an extended column with no value rather than showing a placeholder', () => {
    const noExtras = [
      { key: 'UGVL-6', summary: 'Draft spec',
        status: { name: 'To Do', category: 'new' }, assignee: 'Bob',
        priority: null, duedate: null, resolution: null },
    ];
    mockUseIssues.mockReturnValue({ loading: false, issues: noExtras, total: 1, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'assignee', 'priority', 'duedate', 'resolution'] }} />);
    // Only the assignee shows — empty priority/duedate/resolution are dropped, no stray separators.
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByText(/·/)).not.toBeInTheDocument();
  });

  it('"View all" shows total count and calls router.open with encoded JQL', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 42, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status'] }} />);
    const viewAll = screen.getByRole('button', { name: /view all/i });
    expect(viewAll).toHaveTextContent('42');
    fireEvent.click(viewAll);
    expect(mockRouterOpen).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent('project = UGVL'))
    );
  });
});

// ── T-044: scoreField (RICE Score display) ────────────────────────────────────

describe('IssueListView — scoreField (T-044)', () => {
  it('renders the numeric score per row when config.scoreField is set', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES_WITH_RICE, total: 2, error: null });
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
      fields: ['status'],
      scoreField: 'customfield_11021',
      maxResults: 15,
    }} />);
    // UGVL-10 has score 1500
    expect(screen.getByTestId('issue-score-UGVL-10')).toHaveTextContent('1500');
  });

  it('renders "—" for a null RICE score (honest empty — never fabricates 0)', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES_WITH_RICE, total: 2, error: null });
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
      fields: ['status'],
      scoreField: 'customfield_11021',
      maxResults: 15,
    }} />);
    // UGVL-11 has null score → must render "—"
    expect(screen.getByTestId('issue-score-UGVL-11')).toHaveTextContent('—');
  });

  it('renders 0 (not "—") when RICE score is exactly zero', () => {
    const issueWithZero = [{
      key: 'UGVL-12', summary: 'Project Zero',
      status: { name: 'To Do', category: 'new' }, assignee: null,
      customfield_11021: 0,
    }];
    mockUseIssues.mockReturnValue({ loading: false, issues: issueWithZero, total: 1, error: null });
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
      fields: ['status'],
      scoreField: 'customfield_11021',
    }} />);
    expect(screen.getByTestId('issue-score-UGVL-12')).toHaveTextContent('0');
    expect(screen.getByTestId('issue-score-UGVL-12')).not.toHaveTextContent('—');
  });

  it('does not render score elements when scoreField is absent (byte-identical to existing)', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status', 'assignee'] }} />);
    expect(screen.queryByTestId(/^issue-score-/)).not.toBeInTheDocument();
  });

  it('passes scoreField in the fields array to useIssues for fetching', () => {
    mockUseIssues.mockReturnValue(EMPTY_STATE);
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
      fields: ['status'],
      scoreField: 'customfield_11021',
      maxResults: 15,
    }} />);
    // useIssues must have been called with fields including customfield_11021
    const calledWith = mockUseIssues.mock.calls[0][0];
    expect(calledWith.fields).toContain('customfield_11021');
    // original config.fields ('status') must still be present
    expect(calledWith.fields).toContain('status');
  });

  it('existing render is unchanged: no score elements in role/roadmap tiles (no scoreField)', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    // Roadmap-style config — no scoreField
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype in (Initiative, Project) ORDER BY cf[10015] ASC',
      fields: ['status'],
      maxResults: 10,
      title: 'Roadmap — by start date',
    }} />);
    expect(screen.queryByTestId(/^issue-score-/)).not.toBeInTheDocument();
  });
});

// ── T-044: subtitle → ChartCard caption ──────────────────────────────────────

describe('IssueListView — subtitle caption (T-044)', () => {
  it('renders config.subtitle as a caption below the title', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES_WITH_RICE, total: 2, error: null });
    render(<IssueListView config={{
      jql: 'project = UGVL AND issuetype = Project ORDER BY cf[11021] DESC',
      fields: ['status'],
      scoreField: 'customfield_11021',
      maxResults: 15,
      title: 'Projects by RICE Score',
      subtitle: 'Scores populate as Reach / Impact / Confidence / Effort are filled on each Project',
    }} />);
    expect(screen.getByText(/Scores populate as Reach/)).toBeInTheDocument();
  });

  it('renders no caption when subtitle is absent (byte-identical existing tiles)', () => {
    mockUseIssues.mockReturnValue({ loading: false, issues: ISSUES, total: 2, error: null });
    render(<IssueListView config={{ jql: 'project = UGVL', fields: ['summary', 'status'] }} />);
    expect(screen.queryByText(/Scores populate/)).not.toBeInTheDocument();
  });
});
