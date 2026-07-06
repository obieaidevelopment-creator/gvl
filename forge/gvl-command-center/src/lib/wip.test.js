import { describe, it, expect } from 'vitest';
import { DEFAULT_FLOW_CONFIG, mergeFlowConfig } from './flowconfig';
import { wipLimitFor, buildFlowConfigProperty, FLOW_PROPERTY_KEY } from './wip';

describe('wipLimitFor', () => {
  it('returns the configured limit for a status', () => {
    const cfg = mergeFlowConfig({ wip: { 'In Progress': 3, 'In Test': 0 } });
    expect(wipLimitFor(cfg, 'In Progress')).toBe(3);
  });
  it('returns 0 (no limit) for an unconfigured or zero status', () => {
    expect(wipLimitFor(DEFAULT_FLOW_CONFIG, 'In Test')).toBe(0);
    expect(wipLimitFor(DEFAULT_FLOW_CONFIG, 'Nonexistent')).toBe(0);
  });
});

describe('buildFlowConfigProperty', () => {
  it('surfaces wip/sla/aging for the native layer with a timestamp + source tag', () => {
    const cfg = mergeFlowConfig({ wip: { 'In Progress': 3 }, sla: { approvalHours: 8 } });
    const v = buildFlowConfigProperty(cfg, '2026-06-30T00:00:00.000Z');
    expect(v).toEqual({
      wip: { 'In Progress': 3 },
      sla: { approvalHours: 8, blockedDays: 3, escalateTo: null },
      aging: { nudgeDays: 14, staleDays: 180 },
      updatedAt: '2026-06-30T00:00:00.000Z',
      source: 'gvl-flow',
    });
  });
  it('exposes a stable property key for the native board to read', () => {
    expect(FLOW_PROPERTY_KEY).toBe('gvl.flow.config');
  });
  it('does not leak the full tierPolicy (only the board-relevant tunables)', () => {
    const v = buildFlowConfigProperty(DEFAULT_FLOW_CONFIG, '2026-06-30T00:00:00.000Z');
    expect(v.tierPolicy).toBeUndefined();
  });
});
