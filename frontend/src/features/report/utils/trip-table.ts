import type { Category, Expense } from '@/features/expenses/types/expense';
import { sharedBills } from '@/features/report/utils/trip-report';

type ByMember = Readonly<Record<string, number>>;

/** One bill in the full table. */
export interface TableRow {
  readonly id: string;
  readonly title: string;
  readonly category: Category;
  readonly spentAt: string;
  readonly totalPaise: number;
  readonly paid: ByMember;
  readonly share: ByMember;
}

export interface TableTotals {
  readonly totalPaise: number;
  readonly paid: ByMember;
  readonly share: ByMember;
}

/** Every shared bill, oldest first: the trip as a spreadsheet. */
export function tableRows(expenses: readonly Expense[]): TableRow[] {
  return sharedBills(expenses)
    .sort((a, b) => a.spentAt.localeCompare(b.spentAt) || a.serverSeq - b.serverSeq)
    .map((e) => ({
      id: e.id,
      title: e.title,
      category: e.category,
      spentAt: e.spentAt,
      totalPaise: e.amountPaise,
      paid: Object.fromEntries(e.payers.map((p) => [p.member, p.amount])),
      share: Object.fromEntries(e.shares.map((s) => [s.member, s.amount])),
    }));
}

/** Column totals for the rows given, so leaving categories out re-adds the rest. */
export function tableTotals(rows: readonly TableRow[]): TableTotals {
  const paid: Record<string, number> = {};
  const share: Record<string, number> = {};
  let totalPaise = 0;
  for (const row of rows) {
    totalPaise += row.totalPaise;
    addInto(paid, row.paid);
    addInto(share, row.share);
  }
  return { totalPaise, paid, share };
}

function addInto(sums: Record<string, number>, amounts: ByMember): void {
  for (const [member, amount] of Object.entries(amounts)) {
    sums[member] = (sums[member] ?? 0) + amount;
  }
}
