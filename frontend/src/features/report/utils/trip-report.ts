import type { Category, Expense, Settlement } from '@/features/expenses/types/expense';
import {
  balances,
  coverTransfers,
  settlePlan,
  type Cover,
  type Transfer,
} from '@/shared/money/ledger';

export interface CategorySpend {
  readonly category: Category;
  readonly amountPaise: number;
}

/** One person's line: what they paid, what was theirs, and what covering changed. */
export interface PersonTotals {
  readonly member: string;
  /** Group bills they paid. */
  readonly paidPaise: number;
  /** Their own part of the group's bills. */
  readonly sharePaise: number;
  /** What they pay on top, for friends they cover. */
  readonly coveringPaise: number;
  /** The part of their own share that friends pay for them. */
  readonly coveredPaise: number;
}

/** "What the trip really cost you", from one member's point of view, and the group's totals. */
export interface TripReport {
  /** Your shares plus your personal expenses plus who you cover, less what others cover. */
  readonly realSpendPaise: number;
  readonly sharesPaise: number;
  readonly personalPaise: number;
  /** Friends you pay for, and how much for each. */
  readonly covering: readonly { readonly member: string; readonly amountPaise: number }[];
  readonly coveredPaise: number;
  /** Your shares and personal expenses, biggest first; categories with nothing are left out. */
  readonly byCategory: readonly CategorySpend[];
  /** The whole group's shared bills, biggest first. */
  readonly groupByCategory: readonly CategorySpend[];
  /** Total of all shared expenses in the trip. */
  readonly groupTotalPaise: number;
  /** Everyone with a part in the trip: you first, then who paid most. */
  readonly people: readonly PersonTotals[];
}

/** The group's bills that count: not deleted, not someone's own. */
export function sharedBills(expenses: readonly Expense[]): Expense[] {
  return expenses.filter((e) => !e.deleted && e.kind === 'shared');
}

/** Running totals by key. */
class Sums<K extends string> {
  readonly #totals = new Map<K, number>();

  add(key: K, amount: number): void {
    this.#totals.set(key, this.of(key) + amount);
  }

  of(key: K): number {
    return this.#totals.get(key) ?? 0;
  }

  /** Biggest first, zeros left out; equal amounts by key so the order never flickers. */
  entries(): [K, number][] {
    return [...this.#totals]
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  keys(): K[] {
    return [...this.#totals.keys()];
  }
}

const spend = (sums: Sums<Category>): CategorySpend[] =>
  sums.entries().map(([category, amountPaise]) => ({ category, amountPaise }));

export function tripReport(
  expenses: readonly Expense[],
  me: string,
  covers: readonly Cover[],
): TripReport {
  const bills = sharedBills(expenses);
  const mine = new Sums<Category>();
  const group = new Sums<Category>();
  const paid = new Sums<string>();
  const share = new Sums<string>();
  const covering = new Sums<string>();
  const covered = new Sums<string>();
  const iCover = new Sums<string>();
  let personalPaise = 0;

  for (const e of expenses) {
    if (!e.deleted && e.kind === 'personal' && e.createdByMember === me) {
      personalPaise += e.amountPaise;
      mine.add(e.category, e.amountPaise);
    }
  }
  for (const e of bills) {
    group.add(e.category, e.amountPaise);
    e.payers.forEach((p) => paid.add(p.member, p.amount));
    for (const s of e.shares) {
      share.add(s.member, s.amount);
      if (s.member === me) {
        mine.add(e.category, s.amount);
      }
    }
  }
  for (const t of coverTransfers(covers, bills)) {
    covering.add(t.to, t.amount);
    covered.add(t.from, t.amount);
    if (t.to === me) {
      iCover.add(t.from, t.amount);
    }
  }

  const involved = new Set([...paid.keys(), ...share.keys(), ...covering.keys()]);
  const people = [...involved]
    .map((member) => ({
      member,
      paidPaise: paid.of(member),
      sharePaise: share.of(member),
      coveringPaise: covering.of(member),
      coveredPaise: covered.of(member),
    }))
    .sort(
      (a, b) =>
        Number(b.member === me) - Number(a.member === me) ||
        b.paidPaise - a.paidPaise ||
        a.member.localeCompare(b.member),
    );

  return {
    realSpendPaise: share.of(me) + personalPaise + covering.of(me) - covered.of(me),
    sharesPaise: share.of(me),
    personalPaise,
    covering: iCover.entries().map(([member, amountPaise]) => ({ member, amountPaise })),
    coveredPaise: covered.of(me),
    byCategory: spend(mine),
    groupByCategory: spend(group),
    groupTotalPaise: bills.reduce((sum, e) => sum + e.amountPaise, 0),
    people,
  };
}

export interface PersonCost {
  readonly member: string;
  readonly costPaise: number;
}

/**
 * What the trip cost each person, you first (`mine` is your own report). Personal expenses are
 * counted for you only: nobody can see anyone else's.
 */
export function costOfEach(mine: TripReport, me: string): PersonCost[] {
  const others = mine.people.filter((p) => p.member !== me);
  return [
    { member: me, costPaise: mine.realSpendPaise },
    ...others.map((p) => ({
      member: p.member,
      costPaise: p.sharePaise + p.coveringPaise - p.coveredPaise,
    })),
  ];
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
  covers: readonly Cover[],
): SettleUp {
  const bills = sharedBills(expenses);
  const paid = settlements
    .filter((s) => !s.deleted)
    .map((s) => ({ from: s.fromMember, to: s.toMember, amount: s.amountPaise }));
  const b = balances(memberIds, bills, [...paid, ...coverTransfers(covers, bills)]);
  return { balances: b, plan: settlePlan(b) };
}
