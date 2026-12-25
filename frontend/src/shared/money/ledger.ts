/**
 * SplitOuting's money rules as pure functions, the app's twin of the server's Go `ledger` package.
 * Both run every case in fixtures/ledger-cases.json, so the phone and the server always show
 * the same numbers. All amounts are integer paise.
 */
import { MAX_AMOUNT_PAISE } from '@/shared/money/money';

/** 100% in basis points: a percent split's weights must add up to this. */
export const PERCENT_BASIS = 10_000;

export type SplitMethod = 'equal' | 'exact' | 'percent' | 'shares';

/** A member's part of an expense: `weight` is the input, `amount` the resulting paise. */
export interface Portion {
  readonly member: string;
  readonly weight: number;
  readonly amount: number;
}

export type SplitError =
  'amount_range' | 'no_members' | 'duplicate' | 'bad_weight' | 'percent_total' | 'exact_total';

export type SplitResult =
  | { readonly ok: true; readonly portions: readonly Portion[] }
  | { readonly ok: false; readonly error: SplitError };

/** Person-readable text for each rule failure. */
export const SPLIT_ERROR_TEXT: Record<SplitError, string> = {
  amount_range: 'Enter an amount between Rs 0.01 and Rs 10,00,000.',
  no_members: 'Pick at least one person.',
  duplicate: 'Someone is in the split twice.',
  bad_weight: 'Every share must be more than zero.',
  percent_total: 'Percentages must add up to 100%.',
  exact_total: 'The amounts must add up to the total.',
};

/**
 * Divides `total` between the members. Leftover paise (from rounding down) go one each to the
 * payer first, then to members in the given order: Rs 3,691 / 3 = 123034 (payer), 123033, 123033.
 */
export function split(
  total: number,
  method: SplitMethod,
  parts: readonly { member: string; weight?: number }[],
  payer: string,
): SplitResult {
  if (!Number.isInteger(total) || total < 1 || total > MAX_AMOUNT_PAISE) {
    return { ok: false, error: 'amount_range' };
  }
  if (parts.length === 0) {
    return { ok: false, error: 'no_members' };
  }
  if (new Set(parts.map((p) => p.member)).size !== parts.length) {
    return { ok: false, error: 'duplicate' };
  }
  const weighted = parts.map((p) => ({
    member: p.member,
    weight: method === 'equal' ? 1 : (p.weight ?? 0),
  }));
  if (method !== 'equal' && weighted.some((p) => !validWeight(p.weight))) {
    return { ok: false, error: 'bad_weight' };
  }
  const sum = weighted.reduce((acc, p) => acc + p.weight, 0);
  if (method === 'percent' && sum !== PERCENT_BASIS) {
    return { ok: false, error: 'percent_total' };
  }
  if (method === 'exact') {
    if (sum !== total) {
      return { ok: false, error: 'exact_total' };
    }
    return { ok: true, portions: weighted.map((p) => ({ ...p, amount: p.weight })) };
  }
  return { ok: true, portions: byWeight(total, weighted, sum, payer) };
}

function validWeight(weight: number): boolean {
  return Number.isInteger(weight) && weight >= 1 && weight <= MAX_AMOUNT_PAISE;
}

function byWeight(
  total: number,
  parts: readonly { member: string; weight: number }[],
  sum: number,
  payer: string,
): Portion[] {
  // total <= 1e8 and weights <= 1e8, so total * weight stays far below 2^53.
  const out = parts.map((p) => ({ ...p, amount: Math.floor((total * p.weight) / sum) }));
  let given = out.reduce((acc, p) => acc + p.amount, 0);
  const indexes = out.map((_, i) => i);
  const order = [
    ...indexes.filter((i) => out[i]!.member === payer),
    ...indexes.filter((i) => out[i]!.member !== payer),
  ];
  for (const i of order) {
    if (given === total) {
      break;
    }
    out[i]!.amount += 1;
    given += 1;
  }
  return out;
}

export interface LedgerExpense {
  readonly payers: readonly { member: string; amount: number }[];
  readonly shares: readonly { member: string; amount: number }[];
}

export interface LedgerSettlement {
  readonly from: string;
  readonly to: string;
  readonly amount: number;
}

/** One member's balance: positive = gets money back, negative = owes. */
export function net(paid: number, share: number, sent: number, received: number): number {
  return paid - share + sent - received;
}

/** Each member's balance in paise. Every listed member appears (0 when untouched). */
export function balances(
  members: readonly string[],
  expenses: readonly LedgerExpense[],
  settlements: readonly LedgerSettlement[],
): Record<string, number> {
  const totals = new Map<string, { paid: number; share: number; sent: number; received: number }>();
  const at = (m: string) => {
    let t = totals.get(m);
    if (!t) {
      t = { paid: 0, share: 0, sent: 0, received: 0 };
      totals.set(m, t);
    }
    return t;
  };
  members.forEach(at);
  for (const e of expenses) {
    e.payers.forEach((p) => (at(p.member).paid += p.amount));
    e.shares.forEach((s) => (at(s.member).share += s.amount));
  }
  for (const s of settlements) {
    at(s.from).sent += s.amount;
    at(s.to).received += s.amount;
  }
  const out: Record<string, number> = {};
  for (const [m, t] of totals) {
    out[m] = net(t.paid, t.share, t.sent, t.received);
  }
  return out;
}

/** Which of someone's bills a cover rule takes, and who pays for them. */
export interface CoverRule {
  readonly categories: readonly string[];
  readonly expenseIds: readonly string[];
  /** Split equally between them. Empty: the covered person pays these themselves. */
  readonly payers: readonly string[];
}

/** "Nitin pays Chhoti's drinks, you and Nitin halve the rest." */
export interface Cover {
  /** The person who isn't paying. */
  readonly member: string;
  /** Who pays every bill that no exception takes. Empty: they pay those themselves. */
  readonly payers: readonly string[];
  readonly exceptions: readonly CoverRule[];
}

export interface CoverBill {
  readonly id: string;
  readonly category: string;
  readonly shares: readonly { member: string; amount: number }[];
}

/** One part of a cover worked out: how many bills it takes and what each payer owes for it. */
export interface CoverPart {
  readonly billCount: number;
  readonly total: number;
  readonly portions: readonly { member: string; amount: number }[];
}

/**
 * A cover's parts in rule order, "everything else" last. A bill picked by hand beats its
 * category. Each part is added up first and split once, so odd paise never pile up.
 */
export function coverParts(cover: Cover, bills: readonly CoverBill[]): CoverPart[] {
  const rules = [...cover.exceptions, { payers: cover.payers }];
  const sums = rules.map(() => ({ billCount: 0, total: 0 }));
  for (const bill of bills) {
    const share = bill.shares.find((s) => s.member === cover.member)?.amount ?? 0;
    if (share > 0) {
      const sum = sums[coverRuleIndex(cover, bill)]!;
      sum.billCount += 1;
      sum.total += share;
    }
  }
  return rules.map(({ payers }, i) => {
    const { billCount, total } = sums[i]!;
    const equal = payers.map((member) => ({ member, weight: 1 }));
    return { billCount, total, portions: byWeight(total, equal, payers.length, '') };
  });
}

/** Which exception takes a bill; `exceptions.length` means "everything else". */
export function coverRuleIndex(cover: Cover, bill: CoverBill): number {
  const picked = cover.exceptions.findIndex((r) => r.expenseIds.includes(bill.id));
  if (picked >= 0) {
    return picked;
  }
  const byCategory = cover.exceptions.findIndex((r) => r.categories.includes(bill.category));
  return byCategory >= 0 ? byCategory : cover.exceptions.length;
}

/**
 * What covering moves: from the covered person to each payer. It changes balances exactly like
 * a settlement does, so pass these to `balances` along with the recorded payments.
 */
export function coverTransfers(covers: readonly Cover[], bills: readonly CoverBill[]): Transfer[] {
  return covers.flatMap((cover) =>
    coverParts(cover, bills)
      .flatMap((part) => part.portions)
      .filter((p) => p.amount > 0)
      .map((p) => ({ from: cover.member, to: p.member, amount: p.amount })),
  );
}

export interface Transfer {
  readonly from: string;
  readonly to: string;
  readonly amount: number;
}

/**
 * Pairs the member who owes most with the one owed most, repeatedly, until every balance is 0.
 * At most members-1 transfers (usually the fewest possible, not always). Ties break by member
 * id, exactly as on the server.
 */
export function settlePlan(balancesByMember: Readonly<Record<string, number>>): Transfer[] {
  const debtors: { member: string; amount: number }[] = [];
  const creditors: { member: string; amount: number }[] = [];
  for (const [member, b] of Object.entries(balancesByMember)) {
    if (b < 0) {
      debtors.push({ member, amount: -b });
    } else if (b > 0) {
      creditors.push({ member, amount: b });
    }
  }
  const byLargest = (
    a: { member: string; amount: number },
    b: { member: string; amount: number },
  ) => b.amount - a.amount || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0);
  const plan: Transfer[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(byLargest);
    creditors.sort(byLargest);
    const d = debtors[0]!;
    const c = creditors[0]!;
    const amount = Math.min(d.amount, c.amount);
    plan.push({ from: d.member, to: c.member, amount });
    d.amount -= amount;
    c.amount -= amount;
    if (d.amount === 0) {
      debtors.shift();
    }
    if (c.amount === 0) {
      creditors.shift();
    }
  }
  return plan;
}
