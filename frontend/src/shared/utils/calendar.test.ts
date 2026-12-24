import { describe, expect, it } from '@jest/globals';

import { addMonths, monthWeeks, rangeLength, tapDay } from '@/shared/utils/calendar';

const none = { start: null, end: null };

describe('tapDay', () => {
  it('starts with the first tap and ends with the second', () => {
    const first = tapDay(none, '2026-12-19');
    expect(first).toEqual({ start: '2026-12-19', end: null });
    expect(tapDay(first, '2026-12-22')).toEqual({ start: '2026-12-19', end: '2026-12-22' });
  });

  it('takes the same day twice as a one-day trip, and a range across New Year', () => {
    const first = tapDay(none, '2026-12-30');
    expect(tapDay(first, '2026-12-30')).toEqual({ start: '2026-12-30', end: '2026-12-30' });
    expect(tapDay(first, '2027-01-02')).toEqual({ start: '2026-12-30', end: '2027-01-02' });
  });

  it('starts again on an earlier day, on a third tap, and when only an end was saved', () => {
    const again = { start: '2026-12-10', end: null };
    expect(tapDay({ start: '2026-12-19', end: null }, '2026-12-10')).toEqual(again);
    expect(tapDay({ start: '2026-12-19', end: '2026-12-22' }, '2026-12-10')).toEqual(again);
    expect(tapDay({ start: null, end: '2026-12-22' }, '2026-12-10')).toEqual(again);
  });
});

describe('rangeLength', () => {
  it('counts both ends', () => {
    expect(rangeLength({ start: '2026-12-19', end: '2026-12-22' })).toBe(4);
    expect(rangeLength({ start: '2026-12-30', end: '2027-01-02' })).toBe(4);
    expect(rangeLength({ start: '2026-12-19', end: null })).toBe(1);
    expect(rangeLength(none)).toBe(0);
  });
});

describe('addMonths', () => {
  it('moves across years both ways', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', -12)).toBe('2025-12');
  });
});

describe('monthWeeks', () => {
  it('lays days under their weekday, Sunday first', () => {
    const weeks = monthWeeks('2026-12'); // 1 December 2026 is a Tuesday
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      null,
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(weeks[4]?.slice(4)).toEqual(['2026-12-31', null, null]);
  });

  it('knows leap years and months that need four or six rows', () => {
    expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29);
    expect(monthWeeks('2026-02')).toHaveLength(4);
    expect(monthWeeks('2026-08')).toHaveLength(6);
  });
});
