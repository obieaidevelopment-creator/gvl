import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { ScopeControl } from './ScopeControl';

// Shared, controlled, presentational scope/source picker (T-042 P1 Stage 2). Extracted
// behavior-preservingly from MetricTileEdit so the Report builder reuses the exact scope
// vocabulary (radios + saved-filter select + JQL textarea) and adds a 'project' mode.
const METRIC_MODES = [
  { value: 'default', label: 'Follow global' },
  { value: 'filter', label: 'Saved filter' },
  { value: 'jql', label: 'JQL' },
];
const SOURCE_MODES = [
  { value: 'filter', label: 'Saved filter' },
  { value: 'jql', label: 'JQL' },
  { value: 'project', label: 'Project' },
];
const FILTERS = [
  { id: '1001', name: 'CVI open items' },
  { id: '1002', name: 'All SOC2 approvals' },
];

function noop() {}

describe('ScopeControl', () => {
  it('renders the given modes as radios with the section label', () => {
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="default" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={noop} />
    );
    expect(screen.getByRole('radio', { name: /follow global/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /saved filter/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^jql$/i })).toBeInTheDocument();
  });

  it('checks the radio matching the current mode', () => {
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="jql" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={noop} />
    );
    expect(screen.getByRole('radio', { name: /^jql$/i })).toBeChecked();
    expect(screen.getByRole('radio', { name: /follow global/i })).not.toBeChecked();
  });

  it('filter mode shows a filter <select> populated from jiraFilters', () => {
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="filter" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={noop} />
    );
    expect(screen.getByRole('combobox', { name: /saved filter/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /cvi open items/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /all soc2 approvals/i })).toBeInTheDocument();
  });

  it('jql mode shows a textarea bound to jql', () => {
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="jql" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="project=CVI" onJqlChange={noop} />
    );
    const ta = screen.getByRole('textbox', { name: /jql/i });
    expect(ta).toBeInTheDocument();
    expect(ta.value).toBe('project=CVI');
  });

  it('project mode shows a project-key input bound to projectKey', () => {
    render(
      <ScopeControl label="Source" idPrefix="report" name="report-source" modes={SOURCE_MODES}
        mode="project" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={noop}
        projectKey="UGVL" onProjectKeyChange={noop} />
    );
    const inp = screen.getByRole('textbox', { name: /project key/i });
    expect(inp).toBeInTheDocument();
    expect(inp.value).toBe('UGVL');
  });

  it('fires onModeChange when a radio is clicked', () => {
    const onModeChange = vi.fn();
    render(
      <ScopeControl label="Source" idPrefix="report" name="report-source" modes={SOURCE_MODES}
        mode="filter" onModeChange={onModeChange} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={noop} />
    );
    fireEvent.click(screen.getByRole('radio', { name: /project/i }));
    expect(onModeChange).toHaveBeenCalledWith('project');
  });

  it('fires onFilterIdChange when the filter select changes', () => {
    const onFilterIdChange = vi.fn();
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="filter" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={onFilterIdChange} jql="" onJqlChange={noop} />
    );
    fireEvent.change(screen.getByRole('combobox', { name: /saved filter/i }), { target: { value: '1001' } });
    expect(onFilterIdChange).toHaveBeenCalledWith('1001');
  });

  it('fires onJqlChange when the textarea changes', () => {
    const onJqlChange = vi.fn();
    render(
      <ScopeControl label="Scope" idPrefix="mt" name="mt-scope" modes={METRIC_MODES}
        mode="jql" onModeChange={noop} jiraFilters={FILTERS}
        filterId="" onFilterIdChange={noop} jql="" onJqlChange={onJqlChange} />
    );
    fireEvent.change(screen.getByRole('textbox', { name: /jql/i }), { target: { value: 'project=MVL' } });
    expect(onJqlChange).toHaveBeenCalledWith('project=MVL');
  });
});
