import { describe, expect, it } from '@jest/globals';

import { isCriticalPatch } from '@/features/update/services/ota.service';

describe('critical patch', () => {
  const cutoff = '2026-12-03T10:00:00Z';
  const before = new Date('2026-12-01T08:00:00Z');
  const after = new Date('2026-12-03T10:05:00Z');

  it('installs now when old code meets a patch made after the cutoff', () => {
    expect(isCriticalPatch(cutoff, before, after)).toBe(true);
  });

  it('waits when the phone already runs code from after the cutoff', () => {
    expect(isCriticalPatch(cutoff, after, new Date('2026-12-04T09:00:00Z'))).toBe(false);
  });

  it('waits when the downloaded patch is older than the cutoff', () => {
    expect(isCriticalPatch(cutoff, before, new Date('2026-12-02T09:00:00Z'))).toBe(false);
  });

  it('never forces a restart on a missing or unreadable time', () => {
    expect(isCriticalPatch(undefined, before, after)).toBe(false);
    expect(isCriticalPatch('', before, after)).toBe(false);
    expect(isCriticalPatch('soon', before, after)).toBe(false);
    expect(isCriticalPatch(cutoff, null, after)).toBe(false);
    expect(isCriticalPatch(cutoff, before, null)).toBe(false);
  });
});
