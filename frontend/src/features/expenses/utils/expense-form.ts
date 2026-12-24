import {
  CATEGORY_LABELS,
  type Category,
  type Expense,
  type ExpenseInput,
} from '@/features/expenses/types/expense';
import { split, SPLIT_ERROR_TEXT } from '@/shared/money/ledger';
import { paiseToInput, parseRupees } from '@/shared/money/money';

/** What the add/edit form holds while someone types (amounts as typed text). */
export interface ExpenseForm {
  readonly amountText: string;
  /** Optional: an empty name is saved as the category's. */
  readonly title: string;
  /** The category they tapped; null while it still follows the name. */
  readonly pickedCategory: Category | null;
  readonly payerId: string;
  /** Members sharing it, in the order shown. */
  readonly memberIds: readonly string[];
  readonly method: 'equal' | 'exact';
  /** Exact mode: typed amount per member id. */
  readonly exactText: Readonly<Record<string, string>>;
  /** Only mine, not shared with the group. */
  readonly personal: boolean;
  readonly spentAt: string;
  readonly note: string;
}

export type FormResult =
  | { readonly ok: true; readonly input: ExpenseInput; readonly perPerson: readonly number[] }
  | { readonly ok: false; readonly problem: string };

export const MAX_TITLE = 80;

export function emptyForm(me: string, everyone: readonly string[], now: Date): ExpenseForm {
  return {
    amountText: '',
    title: '',
    pickedCategory: null,
    payerId: me,
    memberIds: [...everyone],
    method: 'equal',
    exactText: {},
    personal: false,
    spentAt: now.toISOString(),
    note: '',
  };
}

/** The form for editing a stored expense. */
export function formFromExpense(e: Expense): ExpenseForm {
  const exact = e.splitMethod === 'exact';
  return {
    amountText: paiseToInput(e.amountPaise),
    title: e.title,
    pickedCategory: e.category,
    payerId: e.payers[0]?.member ?? e.createdByMember,
    memberIds: e.shares.map((s) => s.member),
    method: exact ? 'exact' : 'equal',
    exactText: exact
      ? Object.fromEntries(e.shares.map((s) => [s.member, paiseToInput(s.amount)]))
      : {},
    personal: e.kind === 'personal',
    spentAt: e.spentAt,
    note: e.note,
  };
}

/** Exact mode: how much of the total nobody has been given yet (negative: too much). */
export function exactRemaining(form: ExpenseForm): number {
  const given = form.memberIds.reduce(
    (sum, id) => sum + (parseRupees(form.exactText[id] ?? '') ?? 0),
    0,
  );
  return (parseRupees(form.amountText) ?? 0) - given;
}

/** Checks the form and builds what is saved, plus each person's share for the preview. */
export function buildExpenseInput(form: ExpenseForm, me: string, category: Category): FormResult {
  const amountPaise = parseRupees(form.amountText);
  if (amountPaise === null) {
    return { ok: false, problem: 'Enter the amount, like 1300 or 45.50.' };
  }
  const title = form.title.trim() || CATEGORY_LABELS[category];
  if (title.length > MAX_TITLE) {
    return { ok: false, problem: `Keep the name under ${MAX_TITLE} characters.` };
  }
  const payer = form.personal ? me : form.payerId;
  const memberIds = form.personal ? [me] : form.memberIds;
  if (memberIds.length === 0) {
    return { ok: false, problem: 'Pick who shares it.' };
  }
  let parts: { member: string; weight?: number }[];
  if (form.method === 'exact' && !form.personal) {
    parts = [];
    for (const id of memberIds) {
      const paise = parseRupees(form.exactText[id] ?? '');
      if (paise === null) {
        return { ok: false, problem: 'Enter an amount for everyone in the split.' };
      }
      parts.push({ member: id, weight: paise });
    }
  } else {
    parts = memberIds.map((member) => ({ member }));
  }
  const method = form.method === 'exact' && !form.personal ? 'exact' : 'equal';
  const result = split(amountPaise, method, parts, payer);
  if (!result.ok) {
    return { ok: false, problem: SPLIT_ERROR_TEXT[result.error] };
  }
  return {
    ok: true,
    perPerson: result.portions.map((p) => p.amount),
    input: {
      kind: form.personal ? 'personal' : 'shared',
      title,
      category,
      amountPaise,
      splitMethod: method,
      spentAt: form.spentAt,
      note: form.note.trim(),
      payers: [{ member: payer, amount: amountPaise }],
      parts,
    },
  };
}
