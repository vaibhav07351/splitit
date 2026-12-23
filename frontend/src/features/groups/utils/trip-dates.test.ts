import { describe, expect, it } from '@jest/globals';

import { tripDatesProblem } from '@/features/groups/utils/trip-dates';

describe('tripDatesProblem', () => {
  it('accepts no dates, one date, a range and a single day', () => {
    expect(tripDatesProblem(null, null)).toBeNull();
    expect(tripDatesProblem('2026-12-19', null)).toBeNull();
    expect(tripDatesProblem(null, '2026-12-22')).toBeNull();
    expect(tripDatesProblem('2026-12-19', '2026-12-22')).toBeNull();
    expect(tripDatesProblem('2026-12-19', '2026-12-19')).toBeNull();
  });

  it('refuses an end before the start, across a year too', () => {
    expect(tripDatesProblem('2026-12-22', '2026-12-19')).toBe(
      "The trip can't end before it starts.",
    );
    expect(tripDatesProblem('2027-01-02', '2026-12-30')).not.toBeNull();
  });
});
