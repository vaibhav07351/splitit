import { describe, expect, it } from '@jest/globals';

import {
  formatDateRange,
  dayToDate,
  formatDay,
  formatFullDay,
  formatMonth,
  formatTime,
  localDay,
} from '@/shared/utils/datetime';

describe('dates', () => {
  it('formats days and ranges', () => {
    expect(formatDay('2026-12-20')).toBe('20 Dec');
    expect(formatDateRange('2026-12-19', '2026-12-20')).toBe('19 to 20 Dec');
    expect(formatDateRange('2026-12-30', '2027-01-02')).toBe('30 Dec to 2 Jan');
    expect(formatDateRange('2026-12-19', null)).toBe('From 19 Dec');
    expect(formatDateRange(null, null)).toBe('');
    expect(formatDay('not a date')).toBe('');
    expect(formatDateRange('2026-12-20', '2026-12-20')).toBe('20 Dec');
  });

  it('gives the month and the local calendar day', () => {
    expect(formatMonth('2026-12-20')).toBe('Dec');
    expect(formatMonth('nope')).toBe('');
    const lateNight = new Date(2026, 11, 20, 23, 50).toISOString();
    expect(localDay(lateNight)).toBe('2026-12-20');
    expect(localDay('2026-03-05')).toBe('2026-03-05');
    expect(localDay('nope')).toBe('');
    expect(formatFullDay('2026-12-19')).toBe('19 Dec 2026');
    expect(dayToDate('2026-12-19')?.getDate()).toBe(19);
    expect(dayToDate('2026-12-19T10:00:00Z')).toBeNull();
  });

  it('formats a 12-hour time', () => {
    const d = new Date(2026, 11, 20, 13, 34);
    expect(formatTime(d.toISOString())).toBe('1:34 pm');
    expect(formatTime(new Date(2026, 11, 20, 0, 5).toISOString())).toBe('12:05 am');
  });
});
