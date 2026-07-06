import { describe, it, expect } from 'vitest';
import {
  groupForProjectId, isManagedGroup,
  ALL_ACCESS_GROUP, RESTRICTED_LEVEL_NAME, ACCESS_GROUP_FIELD_NAME, MODULES,
} from './accessmodel';

describe('access-model constants', () => {
  it('match the Python source of truth', () => {
    expect(ALL_ACCESS_GROUP).toBe('ugvl-all-access');
    expect(RESTRICTED_LEVEL_NAME).toBe('Project Restricted');
    expect(ACCESS_GROUP_FIELD_NAME).toBe('Access Group');
    expect(MODULES).toEqual(['CVI', 'MVL', 'PTF', 'EIA', 'VFD']);
  });
});

describe('groupForProjectId', () => {
  it('derives the per-project group', () => {
    expect(groupForProjectId('CVI')).toBe('ugvl-access-CVI');
    expect(groupForProjectId('  MVL ')).toBe('ugvl-access-MVL');
  });
  it('returns null for empty/nullish (fail-open)', () => {
    expect(groupForProjectId('')).toBeNull();
    expect(groupForProjectId(null)).toBeNull();
    expect(groupForProjectId(undefined)).toBeNull();
  });
});

describe('isManagedGroup', () => {
  it('allows only ugvl-access-* and ugvl-all-access', () => {
    expect(isManagedGroup('ugvl-access-CVI')).toBe(true);
    expect(isManagedGroup('ugvl-all-access')).toBe(true);
    expect(isManagedGroup('ugvl-access-')).toBe(false);
    expect(isManagedGroup('site-admins')).toBe(false);
    expect(isManagedGroup('')).toBe(false);
    expect(isManagedGroup(null)).toBe(false);
  });
});
