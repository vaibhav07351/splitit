import { describe, expect, it } from '@jest/globals';

import {
  isBelow,
  isSnoozeActive,
  parseVersion,
  SNOOZE_MS,
  storeStatus,
} from '@/features/update/services/version.service';

describe('version check', () => {
  it('parses plain and suffixed versions', () => {
    expect(parseVersion('4.0.0')).toEqual([4, 0, 0]);
    expect(parseVersion('4.10.2-beta')).toEqual([4, 10, 2]);
    expect(parseVersion('four')).toBeNull();
  });

  it('compares part by part, not as text', () => {
    expect(isBelow('4.2.0', '4.10.0')).toBe(true);
    expect(isBelow('4.10.0', '4.2.0')).toBe(false);
    expect(isBelow('4.0.0', '4.0.0')).toBe(false);
    expect(isBelow('3.9.9', '4.0.0')).toBe(true);
  });

  it('never blocks on a version it cannot read', () => {
    expect(isBelow('dev', '4.0.0')).toBe(false);
    expect(isBelow('4.0.0', '')).toBe(false);
  });
});

describe('store status', () => {
  it('blocks below the minimum, before looking at the latest version', () => {
    expect(storeStatus('4.0.0', { minVersion: '4.1.0', latestVersion: '4.2.0' })).toEqual({
      kind: 'required',
      minimum: '4.1.0',
    });
  });

  it('offers the latest version when this one still works', () => {
    expect(storeStatus('4.1.0', { minVersion: '4.0.0', latestVersion: '4.2.0' })).toEqual({
      kind: 'available',
      latest: '4.2.0',
    });
  });

  it('is current at or above the latest version, or when the server sends none', () => {
    expect(storeStatus('4.2.0', { minVersion: '4.0.0', latestVersion: '4.2.0' })).toEqual({
      kind: 'current',
    });
    expect(storeStatus('4.1.0', { minVersion: '0.0.0' })).toEqual({ kind: 'current' });
  });

  it('says nothing when the server could not be reached', () => {
    expect(storeStatus('4.1.0', null)).toEqual({ kind: 'unknown' });
  });
});

describe('Later on the update card', () => {
  const now = 1_000_000;

  it('hides that version until the snooze runs out', () => {
    expect(isSnoozeActive(`4.2.0|${now + SNOOZE_MS}`, '4.2.0', now)).toBe(true);
    expect(isSnoozeActive(`4.2.0|${now}`, '4.2.0', now)).toBe(false);
  });

  it('shows a newer version straight away', () => {
    expect(isSnoozeActive(`4.2.0|${now + SNOOZE_MS}`, '4.3.0', now)).toBe(false);
  });

  it('ignores missing or damaged values', () => {
    expect(isSnoozeActive(null, '4.2.0', now)).toBe(false);
    expect(isSnoozeActive('4.2.0|soon', '4.2.0', now)).toBe(false);
  });
});
