import type { Category, Expense, Settlement } from '@/features/expenses/types/expense';
import type { ListedGroup } from '@/features/groups/types/group';
import { balanceLine, type BalanceLine } from '@/features/report/utils/balance-line';
import { settleUp, tripReport } from '@/features/report/utils/trip-report';
import { daysBetween, formatDateRange, formatMonth, localDay } from '@/shared/utils/datetime';
import type { Names } from '@/shared/utils/person-words';

/** What this phone has saved of one trip. */
export interface TripRecord {
  readonly expenses: readonly Expense[];
  readonly settlements: readonly Settlement[];
}

/** Who is in a trip. */
export interface TripPeople {
  /** Everyone's name, "You" for the signed-in person (people who left included). */
  readonly names: Names;
  /** Ids of those still in it. */
  readonly active: readonly string[];
}

/** One trip on the home screen. */
export interface TripCard {
  readonly id: string;
  readonly name: string;
  /** Day of the month it starts; null for a trip with no dates and no expenses yet. */
  readonly day: number | null;
  /** "Dec": when it starts, else when it was created. */
  readonly month: string;
  /** "20 to 22 Dec", or "" when there are none. */
  readonly dates: string;
  /** First and last day included; null while either is unknown. */
  readonly days: number | null;
  /** Everyone in it, you too; null until this phone has loaded who that is. */
  readonly peopleCount: number | null;
  /** The others' names. */
  readonly companions: readonly string[];
  /** What most of your money went on. */
  readonly topCategory: Category | null;
  /** Where you stand; null with no expenses, or while the people are unknown. */
  readonly balance: BalanceLine | null;
  /** What the trip really cost you: your shares, your personal expenses and who you covered. */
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
  /** Days of every trip whose length is known. */
  readonly dayCount: number;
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

const NOTHING_SAVED: TripRecord = { expenses: [], settlements: [] };

/** One trip's card, and where it sits in time: its set dates, else first to last expense, else when created. */
function place(
  group: ListedGroup,
  { expenses, settlements }: TripRecord,
  people: TripPeople | undefined,
): Placed {
  const days = expenses.map((e) => localDay(e.spentAt)).filter(Boolean);
  days.sort();
  const firstDay = days[0] ?? null;
  const lastDay = days[days.length - 1] ?? null;
  const start = group.startsOn ?? firstDay;
  const end = group.endsOn ?? (group.startsOn ? null : lastDay);
  const startDay = start ?? localDay(group.createdAt);
  const me = group.myMemberId;
  const report = tripReport(expenses, me, group.covers);
  return {
    card: {
      id: group.id,
      name: group.name,
      day: start ? Number(start.slice(8)) : null,
      month: formatMonth(startDay),
      dates: formatDateRange(start, end),
      days: start && end ? daysBetween(start, end) + 1 : null,
      peopleCount: people?.active.length ?? null,
      companions: (people?.active ?? [])
        .filter((id) => id !== me)
        .map((id) => people?.names[id] ?? ''),
      topCategory: report.byCategory[0]?.category ?? null,
      balance:
        people && expenses.length > 0
          ? balanceLine(
              settleUp(Object.keys(people.names), expenses, settlements, group.covers),
              me,
              people.names,
            )
          : null,
      spentPaise: report.realSpendPaise,
      hasExpenses: expenses.length > 0,
    },
    startDay,
    createdAt: group.createdAt,
  };
}

/**
 * The home dashboard: trips grouped by the year they start, newest first, with trip counts
 * and what they cost you. A trip spanning New Year counts in the year it starts.
 */
export function tripsByYear(
  groups: readonly ListedGroup[],
  trips: Readonly<Record<string, TripRecord>>,
  people: Readonly<Record<string, TripPeople>>,
): TripsOverview {
  const placed = groups
    .map((g) => place(g, trips[g.id] ?? NOTHING_SAVED, people[g.id]))
    .sort(
      (a, b) =>
        b.startDay.localeCompare(a.startDay) ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.card.id.localeCompare(b.card.id),
    );

  const years: { year: number; cards: TripCard[] }[] = [];
  for (const p of placed) {
    const year = Number(p.startDay.slice(0, 4));
    const last = years[years.length - 1];
    if (last?.year === year) {
      last.cards.push(p.card);
    } else {
      years.push({ year, cards: [p.card] });
    }
  }

  const sections = years.map(({ year, cards }) => ({
    year,
    tripCount: cards.length,
    totalPaise: cards.reduce((sum, t) => sum + t.spentPaise, 0),
    trips: cards,
  }));
  return {
    tripCount: placed.length,
    dayCount: placed.reduce((sum, p) => sum + (p.card.days ?? 0), 0),
    totalPaise: sections.reduce((sum, y) => sum + y.totalPaise, 0),
    years: sections,
  };
}
