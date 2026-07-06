import { describe, it, expect } from 'vitest';
import { classifyAging, classifySla, pickTransition, filterUnseen, STALE_LABEL } from './flowsweep';

const DAY = 86400000;
const HOUR = 3600000;
const now = Date.parse('2026-06-30T00:00:00.000Z');
const ago = (ms) => new Date(now - ms).toISOString();

describe('classifyAging', () => {
  const aging = { nudgeDays: 14, staleDays: 180 };
  it('nudges issues idle past nudgeDays but under staleDays', () => {
    const issues = [{ key: 'A-1', updated: ago(20 * DAY), labels: [] }];
    const { nudge, stale } = classifyAging(issues, aging, now);
    expect(nudge).toEqual([{ key: 'A-1', idleDays: 20 }]);
    expect(stale).toEqual([]);
  });
  it('marks issues idle past staleDays as stale (not also nudged)', () => {
    const issues = [{ key: 'A-2', updated: ago(200 * DAY), labels: [] }];
    const { nudge, stale } = classifyAging(issues, aging, now);
    expect(stale).toEqual([{ key: 'A-2', idleDays: 200 }]);
    expect(nudge).toEqual([]);
  });
  it('ignores fresh issues under nudgeDays', () => {
    const r = classifyAging([{ key: 'A-3', updated: ago(3 * DAY), labels: [] }], aging, now);
    expect(r.nudge).toEqual([]);
    expect(r.stale).toEqual([]);
  });
  it('does not re-stale an already-labelled stale issue (idempotent)', () => {
    const issues = [{ key: 'A-4', updated: ago(300 * DAY), labels: [STALE_LABEL] }];
    const r = classifyAging(issues, aging, now);
    expect(r.stale).toEqual([]);
    expect(r.nudge).toEqual([]);
  });
  it('skips issues with no updated timestamp', () => {
    const r = classifyAging([{ key: 'A-5', updated: null, labels: [] }], aging, now);
    expect(r.nudge).toEqual([]);
    expect(r.stale).toEqual([]);
  });
  it('boundary: exactly nudgeDays nudges, exactly staleDays stales', () => {
    const r = classifyAging([
      { key: 'B-1', updated: ago(14 * DAY), labels: [] },
      { key: 'B-2', updated: ago(180 * DAY), labels: [] },
    ], aging, now);
    expect(r.nudge.map((x) => x.key)).toEqual(['B-1']);
    expect(r.stale.map((x) => x.key)).toEqual(['B-2']);
  });
});

describe('classifySla', () => {
  const sla = { approvalHours: 24 };
  it('notifies a freshly-waiting issue under the SLA', () => {
    const r = classifySla([{ key: 'S-1', enteredAt: ago(2 * HOUR) }], sla, now);
    expect(r.notify.map((x) => x.key)).toEqual(['S-1']);
    expect(r.escalate).toEqual([]);
  });
  it('escalates an issue past the SLA', () => {
    const r = classifySla([{ key: 'S-2', enteredAt: ago(48 * HOUR) }], sla, now);
    expect(r.escalate.map((x) => x.key)).toEqual(['S-2']);
    expect(r.notify).toEqual([]);
  });
  it('boundary: exactly approvalHours escalates', () => {
    const r = classifySla([{ key: 'S-3', enteredAt: ago(24 * HOUR) }], sla, now);
    expect(r.escalate.map((x) => x.key)).toEqual(['S-3']);
  });
  it('treats a missing enteredAt as just-entered (notify)', () => {
    const r = classifySla([{ key: 'S-4', enteredAt: null }], sla, now);
    expect(r.notify.map((x) => x.key)).toEqual(['S-4']);
  });
});

describe('pickTransition', () => {
  const transitions = [
    { id: '11', name: 'Start Progress' },
    { id: '31', name: 'Done' },
    { id: '41', name: 'Closed' },
  ];
  it('matches a transition by name (case-insensitive), honoring the preference order', () => {
    expect(pickTransition(transitions, ['Closed', 'Done'])).toEqual({ id: '41', name: 'Closed' });
    expect(pickTransition(transitions, ['done'])).toEqual({ id: '31', name: 'Done' });
  });
  it('returns null when no preferred name is available', () => {
    expect(pickTransition(transitions, ['Reopen'])).toBe(null);
    expect(pickTransition([], ['Done'])).toBe(null);
    expect(pickTransition(null, ['Done'])).toBe(null);
  });
});

describe('filterUnseen', () => {
  it('drops keys already in the seen list', () => {
    expect(filterUnseen(['A', 'B', 'C'], ['B'])).toEqual(['A', 'C']);
  });
  it('returns all when seen is empty', () => {
    expect(filterUnseen(['A', 'B'], [])).toEqual(['A', 'B']);
  });
});
