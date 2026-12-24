import type { Expense } from '@/features/expenses/types/expense';
import { sharedBills, type TripReport } from '@/features/report/utils/trip-report';
import { percentOf } from '@/shared/money/money';
import { daysBetween, localDay } from '@/shared/utils/datetime';

/** Facts about the trip worth a glance. A fact with nothing to say is null. */
export interface TripInsights {
  /** Who put in the most money, and their part of the group's total. */
  readonly topPayer: { readonly member: string; readonly percent: number } | null;
  readonly biggest: { readonly title: string; readonly amountPaise: number } | null;
  /** Bills you had no part in. */
  readonly skipped: { readonly count: number; readonly amountPaise: number } | null;
  /** What the trip cost you per day, for trips of two days or more. */
  readonly perDay: { readonly days: number; readonly amountPaise: number } | null;
}

export interface TripDays {
  readonly startsOn: string | null;
  readonly endsOn: string | null;
}

export function tripInsights(
  expenses: readonly Expense[],
  report: TripReport,
  me: string,
  dates: TripDays,
): TripInsights {
  const bills = sharedBills(expenses);
  const top = [...report.people].sort((a, b) => b.paidPaise - a.paidPaise)[0];
  const biggest = [...bills].sort((a, b) => b.amountPaise - a.amountPaise)[0];
  const skipped = bills.filter((e) => !e.shares.some((s) => s.member === me));
  const days = tripLength(expenses, dates);
  return {
    topPayer:
      top && top.paidPaise > 0
        ? { member: top.member, percent: percentOf(top.paidPaise, report.groupTotalPaise) }
        : null,
    biggest: biggest ? { title: biggest.title, amountPaise: biggest.amountPaise } : null,
    skipped:
      skipped.length > 0
        ? {
            count: skipped.length,
            amountPaise: skipped.reduce((sum, e) => sum + e.amountPaise, 0),
          }
        : null,
    perDay:
      days > 1 && report.realSpendPaise > 0
        ? { days, amountPaise: Math.round(report.realSpendPaise / days) }
        : null,
  };
}

/** Days from the trip's dates, else from the first to the last expense, both included. */
function tripLength(expenses: readonly Expense[], dates: TripDays): number {
  const spentOn = expenses
    .filter((e) => !e.deleted)
    .map((e) => localDay(e.spentAt))
    .sort();
  const useDates = dates.startsOn !== null && dates.endsOn !== null;
  const first = useDates ? dates.startsOn : spentOn[0];
  const last = useDates ? dates.endsOn : spentOn[spentOn.length - 1];
  return first && last ? daysBetween(first, last) + 1 : 0;
}
