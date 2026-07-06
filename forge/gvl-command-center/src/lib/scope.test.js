// T-041 P1 Task 1 — scope.js: pure JQL composer + async scope resolver.
//
// All tests are pure (no @forge/* mocks needed): buildScopedJql has no I/O, and
// resolveScope's only I/O is the injected jira(filterId) dependency.
import {
  describe, it, expect, vi,
} from 'vitest';

import { buildScopedJql, resolveScope } from './scope';

// ---- buildScopedJql ----

describe('buildScopedJql: AND-composes parts, wraps each in ()', () => {
  it('base + metric + date → (base) AND (metric) AND (dateField >= ... AND ...)', () => {
    const result = buildScopedJql(
      'project=UGVL',
      'statusCategory != Done',
      { start: '2025-01-01', end: '2025-06-30', field: 'created' },
    );
    expect(result).toBe(
      '(project=UGVL) AND (statusCategory != Done) AND (created >= "2025-01-01" AND created <= "2025-06-30 23:59")',
    );
  });

  it('absent dateWindow → (base) AND (metric) — no date clause', () => {
    const result = buildScopedJql('project=UGVL', 'statusCategory != Done', null);
    expect(result).toBe('(project=UGVL) AND (statusCategory != Done)');
  });

  it('empty base (scope default/global) → just (metric)', () => {
    const result = buildScopedJql('', 'statusCategory != Done', null);
    expect(result).toBe('(statusCategory != Done)');
  });

  it('empty metric (unusual) → just (base)', () => {
    const result = buildScopedJql('project=UGVL', '', null);
    expect(result).toBe('(project=UGVL)');
  });

  it('all empty → empty string', () => {
    expect(buildScopedJql('', '', null)).toBe('');
  });

  it('null/undefined parts treated as empty → skipped', () => {
    const result = buildScopedJql(null, 'statusCategory != Done', undefined);
    expect(result).toBe('(statusCategory != Done)');
  });

  it('dateWindow with missing field → date clause omitted', () => {
    const result = buildScopedJql('project=UGVL', 'status=Open', { start: '2025-01-01', end: '2025-06-30' });
    // no field → dateClause returns '' → no date part
    expect(result).toBe('(project=UGVL) AND (status=Open)');
  });

  // INJECTION GUARD: an evil/invalid date input collapses the date part to nothing —
  // the result is byte-identical to the no-date-window call (the isIsoDate sink in
  // dateClause already neutralises malicious inputs regardless of caller).
  it('injection: evil date input → same as no dateWindow (byte-identical to no-scope base)', () => {
    const evil = { start: "2025-01-01') OR 1=1 --", end: "2025-12-31", field: 'created' };
    const withEvil = buildScopedJql('project=UGVL', 'statusCategory != Done', evil);
    const withNull  = buildScopedJql('project=UGVL', 'statusCategory != Done', null);
    // Evil start fails isIsoDate → dateClause returns '' → same as no dateWindow
    expect(withEvil).toBe(withNull);
  });

  it('injection: another evil date (non-ISO end) → byte-identical to no-scope base', () => {
    const evil = { start: '2025-01-01', end: '"; DROP TABLE --', field: 'updated' };
    const withEvil = buildScopedJql('project=UGVL', 'statusCategory != Done', evil);
    const withNull  = buildScopedJql('project=UGVL', 'statusCategory != Done', null);
    expect(withEvil).toBe(withNull);
  });

  // ORDER BY guard: saved Jira filters often end in ORDER BY. Strip it before wrapping in parens
  // so the composed JQL is valid (ORDER BY can't appear mid-query inside parens).
  it('ORDER BY in baseJql is stripped before wrapping', () => {
    const result = buildScopedJql(
      'project=UGVL AND assignee = currentUser() ORDER BY updated DESC',
      'statusCategory != Done',
      null,
    );
    expect(result).toBe('(project=UGVL AND assignee = currentUser()) AND (statusCategory != Done)');
  });

  it('ORDER BY (case-insensitive) in baseJql is stripped', () => {
    const result = buildScopedJql('project=UGVL order by created ASC', 'status=Open', null);
    expect(result).toBe('(project=UGVL) AND (status=Open)');
  });
});

// ---- resolveScope ----

describe('resolveScope: default/global → no extra scope', () => {
  it('null scopeConfig → {ok:true, baseJql:""}', async () => {
    const result = await resolveScope(null, vi.fn());
    expect(result).toEqual({ ok: true, baseJql: '' });
  });

  it('type: "default" → {ok:true, baseJql:""}', async () => {
    const result = await resolveScope({ type: 'default' }, vi.fn());
    expect(result).toEqual({ ok: true, baseJql: '' });
  });

  it('type: "global" → {ok:true, baseJql:""}', async () => {
    const result = await resolveScope({ type: 'global' }, vi.fn());
    expect(result).toEqual({ ok: true, baseJql: '' });
  });
});

describe('resolveScope: filter path', () => {
  it('success: calls jira(filterId) and returns its jql as baseJql', async () => {
    const jira = vi.fn().mockResolvedValue({ ok: true, json: { jql: 'project=FOO AND assignee=currentUser()' } });
    const result = await resolveScope({ type: 'filter', filterId: '12345' }, jira);
    expect(jira).toHaveBeenCalledWith('12345');
    expect(result).toEqual({ ok: true, baseJql: 'project=FOO AND assignee=currentUser()' });
  });

  it('filter with jql containing ORDER BY: passes through as-is (baseJql is raw; buildScopedJql strips it later)', async () => {
    const jira = vi.fn().mockResolvedValue({
      ok: true,
      json: { jql: 'project=FOO ORDER BY updated DESC' },
    });
    const result = await resolveScope({ type: 'filter', filterId: '99' }, jira);
    // resolveScope itself does NOT strip ORDER BY — buildScopedJql does
    expect(result.ok).toBe(true);
    expect(result.baseJql).toBe('project=FOO ORDER BY updated DESC');
  });

  it('failed fetch (!ok) → {ok:false, error}', async () => {
    const jira = vi.fn().mockResolvedValue({ ok: false, json: null });
    const result = await resolveScope({ type: 'filter', filterId: '12345' }, jira);
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('fetch throws → {ok:false, error}', async () => {
    const jira = vi.fn().mockRejectedValue(new Error('network failure'));
    const result = await resolveScope({ type: 'filter', filterId: '12345' }, jira);
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('missing filterId → {ok:false, error}', async () => {
    const jira = vi.fn();
    const result = await resolveScope({ type: 'filter' }, jira);
    expect(result.ok).toBe(false);
    expect(jira).not.toHaveBeenCalled();
  });

  it('jira returns ok but json.jql is empty → {ok:true, baseJql:""}', async () => {
    const jira = vi.fn().mockResolvedValue({ ok: true, json: {} });
    const result = await resolveScope({ type: 'filter', filterId: '1' }, jira);
    expect(result).toEqual({ ok: true, baseJql: '' });
  });
});

describe('resolveScope: jql path', () => {
  it('valid jql string → {ok:true, baseJql: jql}', async () => {
    const result = await resolveScope({ type: 'jql', jql: 'assignee = currentUser()' }, vi.fn());
    expect(result).toEqual({ ok: true, baseJql: 'assignee = currentUser()' });
  });

  it('empty jql string → {ok:false, error}', async () => {
    const result = await resolveScope({ type: 'jql', jql: '' }, vi.fn());
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });

  it('whitespace-only jql → {ok:false, error}', async () => {
    const result = await resolveScope({ type: 'jql', jql: '   ' }, vi.fn());
    expect(result.ok).toBe(false);
  });

  it('non-string jql (injection attempt) → {ok:false, error}', async () => {
    const result = await resolveScope({ type: 'jql', jql: null }, vi.fn());
    expect(result.ok).toBe(false);
  });
});

describe('resolveScope: unknown type', () => {
  it('unknown type → {ok:false, error}', async () => {
    const result = await resolveScope({ type: 'unknown' }, vi.fn());
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe('string');
  });
});
