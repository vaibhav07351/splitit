import type { Expense } from '@/features/expenses/types/expense';
import type { ListedGroup } from '@/features/groups/types/group';
import { tripReport } from '@/features/report/utils/trip-report';
import { formatDateRange, formatMonth, localDay } from '@/shared/utils/datetime';

/** One trip on the home screen. */
export interface TripCard {
  readonly id: string;
  readonly name: string;
  /** "20 to 22 Dec", or "Created Dec" for a trip with no dates and no expenses yet. */
  readonly dates: string;
  /** What the trip really cost you: your shares plus your personal expenses. */
  readonly spentPaise: number;
  readonly hasExpenses: boolean;
}

export interface YearSection {
  readonly year: number;
  readonly tripCount: number;
  readonly totalPaise: number;
  /** Newest trip first. */
  readonly trips: readonly TripCard[];
}

export interface TripsOverview {
  readonly tripCount: number;
  readonly yearCount: number;
  readonly totalPaise: number;
  /** Newest year first. */
  readonly years: readonly YearSection[];
}

interface Placed {
  readonly card: TripCard;
  /** YYYY-MM-DD the trip starts, used for its year and order. */
  readonly startDay: string;
  readonly createdAt: string;
}

/** Where a trip sits in time: its set dates, else first to last expense, else when created. */
function place(group: ListedGroup, expenses: readonly Expense[]): Placed {
  const days = expenses.map((e) => localDay(e.spentAt)).filter(Boolean);
  days.sort();
  const firstDay = days[0] ?? null;
  const lastDay = days[days.length - 1] ?? null;
  const start = group.startsOn ?? firstDay;
  const end = group.endsOn ?? (group.startsOn ? null : lastDay);
  const dates =
    start || end ? formatDateRange(start, end) : `Created ${formatMonth(group.createdAt)}`;
  return {
    card: {
      id: group.id,
      name: group.name,
      dates,
      spentPaise: tripReport(expenses, group.myMemberId).realSpendPaise,
      hasExpenses: expenses.length > 0,
    },
    startDay: start ?? localDay(group.createdAt),
    createdAt: group.createdAt,
  };
}

/**
 * The home dashboard: trips grouped by the year they start, newest first, with trip counts
 * and what they cost you. A trip spanning New Year counts in the year it starts.
 */
export function tripsByYear(
  groups: readonly ListedGroup[],
  expensesByTrip: Readonly<Record<string, readonly Expense[]>>,
): TripsOverview {
  const placed = groups
    .map((g) =>
      place(
        g,
        (expensesByTrip[g.id] ?? []).filter((e) => !e.deleted),
      ),
    )
    .sort(
      (a, b) =>
        b.startDay.localeCompare(a.startDay) ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.card.id.localeCompare(b.card.id),
    );

  const years: { year: number; trips: TripCard[] }[] = [];
  for (const p of placed) {
    const year = Number(p.startDay.slice(0, 4));
    const last = years[years.length - 1];
    if (last?.year === year) {
      last.trips.push(p.card);
    } else {
      years.push({ year, trips: [p.card] });
    }
  }

  const sections = years.map(({ year, trips }) => ({
    year,
    tripCount: trips.length,
    totalPaise: trips.reduce((sum, t) => sum + t.spentPaise, 0),
    trips,
  }));
  return {
    tripCount: placed.length,
    yearCount: sections.length,
    totalPaise: sections.reduce((sum, y) => sum + y.totalPaise, 0),
    years: sections,
  };
}
