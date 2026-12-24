/**
 * Editing who pays for a friend, as pure steps on a `Cover`. The parts on screen are the cover's
 * exceptions in order, then "everything else" (index `exceptions.length`).
 */
import { CATEGORY_LABELS, type Category, type Expense } from '@/features/expenses/types/expense';
import { coverRuleIndex, type Cover, type CoverRule } from '@/shared/money/ledger';

export const EMPTY_RULE: CoverRule = { categories: [], expenseIds: [], payers: [] };

/** The bills a person has a part in: the ones there is something to cover. */
export function billsOf(member: string, bills: readonly Expense[]): Expense[] {
  return bills.filter((b) => b.shares.some((s) => s.member === member && s.amount > 0));
}

/** The person's saved cover, or an empty one to start from. */
export function draftFor(member: string, covers: readonly Cover[]): Cover {
  return covers.find((c) => c.member === member) ?? { member, payers: [], exceptions: [] };
}

/** Adds or removes a payer of one part, keeping payers in the trip's member order. */
export function togglePayer(
  cover: Cover,
  part: number,
  payer: string,
  memberIds: readonly string[],
): Cover {
  const current = part < cover.exceptions.length ? cover.exceptions[part]!.payers : cover.payers;
  const payers = memberIds.filter((id) => current.includes(id) !== (id === payer));
  return part < cover.exceptions.length
    ? replaceRule(cover, part, { ...cover.exceptions[part]!, payers })
    : { ...cover, payers };
}

/** Puts a whole category in a part (later bills too), or takes it out. */
export function toggleCategory(
  cover: Cover,
  part: number,
  category: Category,
  bills: readonly Expense[],
): Cover {
  const inside = cover.exceptions[part]!.categories.includes(category);
  const ids = new Set(bills.filter((b) => b.category === category).map((b) => b.id));
  // The category is in one place only, and none of its bills are picked by hand elsewhere.
  const exceptions = cover.exceptions.map((r, i) => ({
    ...r,
    categories: [
      ...r.categories.filter((c) => c !== category),
      ...(i === part && !inside ? [category] : []),
    ],
    expenseIds: r.expenseIds.filter((id) => !ids.has(id)),
  }));
  return { ...cover, exceptions };
}

/**
 * Puts one bill in a part, or takes it out. Taking one out of a whole category picks the
 * category's other bills by hand instead.
 */
export function toggleBill(
  cover: Cover,
  part: number,
  bill: Expense,
  bills: readonly Expense[],
): Cover {
  const inside = coverRuleIndex(cover, bill) === part;
  const others = cover.exceptions.map((r) => ({
    ...r,
    expenseIds: r.expenseIds.filter((id) => id !== bill.id),
  }));
  const rule = others[part]!;
  if (!inside) {
    others[part] = { ...rule, expenseIds: [...rule.expenseIds, bill.id] };
  } else if (rule.categories.includes(bill.category)) {
    const rest = bills.filter(
      (b) => b.id !== bill.id && b.category === bill.category && coverRuleIndex(cover, b) === part,
    );
    others[part] = {
      ...rule,
      categories: rule.categories.filter((c) => c !== bill.category),
      expenseIds: [...new Set([...rule.expenseIds, ...rest.map((b) => b.id)])],
    };
  }
  return { ...cover, exceptions: others };
}

/** What a part is called: "Drinks and smoke", "Hotel, Beer", "Everything else". */
export function partTitle(cover: Cover, part: number, bills: readonly Expense[]): string {
  const rule = cover.exceptions[part];
  if (!rule) {
    return cover.exceptions.length > 0 ? 'Everything else' : 'All their expenses';
  }
  const labels = rule.categories.map((c) => CATEGORY_LABELS[c as Category] ?? 'Other');
  const picked = bills.filter((b) => rule.expenseIds.includes(b.id)).map((b) => b.title);
  const names = [...labels, ...picked];
  if (names.length === 0) {
    return 'Some expenses';
  }
  return names.length > 3
    ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
    : names.join(', ');
}

/** The rules as they are saved: parts nothing was picked for are dropped. */
export function finished(cover: Cover): Cover {
  return {
    ...cover,
    exceptions: cover.exceptions.filter((r) => r.categories.length + r.expenseIds.length > 0),
  };
}

/** Whether anybody pays anything (the server refuses a cover without a payer). */
export function hasPayer(cover: Cover): boolean {
  const { payers, exceptions } = finished(cover);
  return payers.length > 0 || exceptions.some((r) => r.payers.length > 0);
}

/** The trip's covers with this person's replaced, or removed when `cover` is null. */
export function replaceCover(
  covers: readonly Cover[],
  member: string,
  cover: Cover | null,
): Cover[] {
  return [...covers.filter((c) => c.member !== member), ...(cover ? [finished(cover)] : [])];
}

/** Everyone who pays something in this cover, in the trip's member order. */
export function payersOf(cover: Cover, memberIds: readonly string[]): string[] {
  const all = new Set([...cover.payers, ...cover.exceptions.flatMap((r) => r.payers)]);
  return memberIds.filter((id) => all.has(id));
}

function replaceRule(cover: Cover, part: number, rule: CoverRule): Cover {
  return { ...cover, exceptions: cover.exceptions.map((r, i) => (i === part ? rule : r)) };
}
