import { daysBetween, localDay } from '@/shared/utils/datetime';

/** Picked days as YYYY-MM-DD. Only `start` set means the end isn't known (yet). */
export interface DayRange {
  readonly start: string | null;
  readonly end: string | null;
}

/**
 * One calendar for both dates: the first tap starts the range, the next one ends it. A tap
 * before the start, or once both are set, starts again from that day.
 */
export function tapDay({ start, end }: DayRange, day: string): DayRange {
  return start && !end && day >= start ? { start, end: day } : { start: day, end: null };
}

/** How many days a range covers, both ends included (1 while there is no end). */
export function rangeLength({ start, end }: DayRange): number {
  return start ? daysBetween(start, end ?? start) + 1 : 0;
}

/** "2026-12" a number of months later (negative: earlier). */
export function addMonths(month: string, count: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  // The 1st at noon: never shifted into another month by a clock change.
  return localDay(new Date(year, m - 1 + count, 1, 12).toISOString()).slice(0, 7);
}

/** A month's weeks, Sunday first, with null where a day belongs to another month. */
export function monthWeeks(month: string): (string | null)[][] {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const blanks = new Date(year, m - 1, 1).getDay();
  const count = new Date(year, m, 0).getDate();
  const cells = Array.from({ length: Math.ceil((blanks + count) / 7) * 7 }, (_, i) => {
    const day = i - blanks + 1;
    return day >= 1 && day <= count ? `${month}-${String(day).padStart(2, '0')}` : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
