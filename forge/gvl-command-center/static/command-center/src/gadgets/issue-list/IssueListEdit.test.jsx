import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

const invoke = vi.fn();
const submit = vi.fn();
vi.mock('@forge/bridge', () => ({
  invoke: (...a) => invoke(...a),
  view:   { submit: (...a) => submit(...a) },
  router: { open: vi.fn() },
}));

// Stub the live-preview component to avoid useIssues + bridge noise in edit tests.
vi.mock('./IssueListView', () => ({
  IssueListView: ({ config }) => <div data-testid="issue-list-preview">{config.jql}</div>,
}));

import { IssueListEdit } from './IssueListEdit';

beforeEach(() => { invoke.mockReset(); submit.mockReset(); });

describe('IssueListEdit', () => {
  it('renders JQL textarea, max results select, and title input', () => {
    render(<IssueListEdit config={{}} />);
    expect(screen.getByLabelText(/jql query/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/max results/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/title/i)).toBeInTheDocument();
  });

  it('save button is disabled when JQL is empty', () => {
    render(<IssueListEdit config={{}} />);
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('save button becomes enabled when JQL is entered', () => {
    render(<IssueListEdit config={{}} />);
    fireEvent.change(screen.getByLabelText(/jql query/i), { target: { value: 'project = UGVL' } });
    expect(screen.getByRole('button', { name: /save/i })).not.toBeDisabled();
  });

  it('save submits the correct config shape', () => {
    render(<IssueListEdit config={{}} />);
    fireEvent.change(screen.getByLabelText(/jql query/i),    { target: { value: 'project = UGVL' } });
    fireEvent.change(screen.getByLabelText(/max results/i),  { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/title/i),        { target: { value: 'My Issues' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ jql: 'project = UGVL', maxResults: 20, title: 'My Issues' })
    );
  });

  it('preview hidden when JQL is blank', () => {
    render(<IssueListEdit config={{}} />);
    expect(screen.queryByTestId('issue-list-preview')).not.toBeInTheDocument();
  });

  it('preview shown and updates when JQL is entered', () => {
    render(<IssueListEdit config={{}} />);
    fireEvent.change(screen.getByLabelText(/jql query/i), { target: { value: 'project = UGVL' } });
    expect(screen.getByTestId('issue-list-preview')).toHaveTextContent('project = UGVL');
  });
});
