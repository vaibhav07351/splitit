import type { Category, Expense, Settlement } from '@/features/expenses/types/expense';
import { balances, settlePlan, type Transfer } from '@/shared/money/ledger';

/** One category's part of what the trip cost someone. */
export interface CategorySpend {
  readonly category: Category;
  readonly amountPaise: number;
}

/** "What the trip really cost you", from one member's point of view. */
export interface TripReport {
  /** Your shares of group expenses plus your personal expenses. */
  readonly realSpendPaise: number;
  readonly sharesPaise: number;
  readonly personalPaise: number;
  /** What you paid out of your own pocket (group bills you paid plus personal ones). */
  readonly paidUpfrontPaise: number;
  /** Biggest first; categories with nothing are left out. */
  readonly byCategory: readonly CategorySpend[];
  /** Each member's share of the group's shared expenses (personal never included). */
  readonly groupShares: Readonly<Record<string, number>>;
  /** Total of all shared expenses in the trip. */
  readonly groupTotalPaise: number;
}

const live = (e: Expense) => !e.deleted;

export function tripReport(expenses: readonly Expense[], me: string): TripReport {
  let sharesPaise = 0;
  let personalPaise = 0;
  let paidUpfrontPaise = 0;
  let groupTotalPaise = 0;
  const byCategory = new Map<Category, number>();
  const groupShares: Record<string, number> = {};

  for (const e of expenses.filter(live)) {
    if (e.kind === 'personal') {
      if (e.createdByMember === me) {
        personalPaise += e.amountPaise;
        paidUpfrontPaise += e.amountPaise;
        byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amountPaise);
      }
      continue;
    }
    groupTotalPaise += e.amountPaise;
    for (const s of e.shares) {
      groupShares[s.member] = (groupShares[s.member] ?? 0) + s.amount;
      if (s.member === me) {
        sharesPaise += s.amount;
        byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + s.amount);
      }
    }
    for (const p of e.payers) {
      if (p.member === me) {
        paidUpfrontPaise += p.amount;
      }
    }
  }

  return {
    realSpendPaise: sharesPaise + personalPaise,
    sharesPaise,
    personalPaise,
    paidUpfrontPaise,
    byCategory: [...byCategory.entries()]
      .filter(([, amount]) => amount > 0)
      .map(([category, amountPaise]) => ({ category, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category)),
    groupShares,
    groupTotalPaise,
  };
}

/** Who owes what, and the fewest transfers to clear it. */
export interface SettleUp {
  readonly balances: Readonly<Record<string, number>>;
  readonly plan: readonly Transfer[];
}

export function settleUp(
  memberIds: readonly string[],
  expenses: readonly Expense[],
  settlements: readonly Settlement[],
): SettleUp {
  const shared = expenses.filter((e) => live(e) && e.kind === 'shared');
  const paid = settlements
    .filter((s) => !s.deleted)
    .map((s) => ({ from: s.fromMember, to: s.toMember, amount: s.amountPaise }));
  const b = balances(memberIds, shared, paid);
  return { balances: b, plan: settlePlan(b) };
}
