import { describe, expect, it } from '@jest/globals';

import {
  billsOf,
  draftFor,
  EMPTY_RULE,
  hasPayer,
  partTitle,
  replaceCover,
  toggleBill,
  toggleCategory,
  togglePayer,
} from '@/features/cover/utils/cover-draft';
import type { Category, Expense } from '@/features/expenses/types/expense';
import { coverParts, type Cover } from '@/shared/money/ledger';

const MEMBERS = ['nitin', 'apoorv', 'chhoti', 'vaibhav'];

function bill(id: string, title: string, category: Category, chhoti: number): Expense {
  return {
    id,
    groupId: 'g',
    kind: 'shared',
    title,
    category,
    amountPaise: chhoti * 3,
    splitMethod: 'equal',
    spentAt: '2026-12-20T08:00:00.000Z',
    note: '',
    payers: [{ member: 'nitin', amount: chhoti * 3, weight: 0 }],
    shares: [
      { member: 'nitin', amount: chhoti * 2, weight: 1 },
      { member: 'chhoti', amount: chhoti, weight: 1 },
    ],
    createdByMember: 'nitin',
    version: 1,
    serverSeq: 1,
    deleted: false,
  };
}

const bills = [
  bill('e_beer', 'Beer', 'drinks', 28667),
  bill('e_daaru', 'Daaru', 'drinks', 80000),
  bill('e_hotel', 'Hotel', 'stay', 187500),
  bill('e_magnet', 'Magnet', 'shopping', 0),
];
const theirs = billsOf('chhoti', bills);

/** Chhoti's drinks to Nitin, the rest halved, built tap by tap like on the screen. */
function built(): Cover {
  let c: Cover = { ...draftFor('chhoti', []), exceptions: [EMPTY_RULE] };
  c = toggleCategory(c, 0, 'drinks', theirs);
  c = togglePayer(c, 0, 'nitin', MEMBERS);
  c = togglePayer(c, 1, 'vaibhav', MEMBERS);
  return togglePayer(c, 1, 'nitin', MEMBERS);
}

describe('building a cover', () => {
  it('leaves out bills the person has no part in', () => {
    expect(theirs.map((b) => b.id)).toEqual(['e_beer', 'e_daaru', 'e_hotel']);
  });

  it('gives the drinks to one person and halves the rest', () => {
    const c = built();
    expect(c).toEqual({
      member: 'chhoti',
      payers: ['nitin', 'vaibhav'],
      exceptions: [{ categories: ['drinks'], expenseIds: [], payers: ['nitin'] }],
    });
    expect(coverParts(c, theirs).map((p) => [p.billCount, p.total])).toEqual([
      [2, 108667],
      [1, 187500],
    ]);
    expect(togglePayer(c, 1, 'nitin', MEMBERS).payers).toEqual(['vaibhav']);
  });

  it('taking one bill out of a category keeps the others, picked by hand', () => {
    const c = toggleBill(built(), 0, theirs[0]!, theirs);
    expect(c.exceptions[0]).toMatchObject({ categories: [], expenseIds: ['e_daaru'] });
    const back = toggleBill(c, 0, theirs[0]!, theirs);
    expect(back.exceptions[0]?.expenseIds).toEqual(['e_daaru', 'e_beer']);
    // Tapping the category again takes it whole, so later drinks follow too.
    expect(toggleCategory(back, 0, 'drinks', theirs).exceptions[0]).toMatchObject({
      categories: ['drinks'],
      expenseIds: [],
    });
  });

  it('a bill moved to another part leaves the first', () => {
    const two = { ...built(), exceptions: [...built().exceptions, EMPTY_RULE] };
    const moved = toggleBill(two, 1, theirs[0]!, theirs);
    expect(coverParts(moved, theirs).map((p) => p.billCount)).toEqual([1, 1, 1]);
    const all = toggleCategory(moved, 1, 'drinks', theirs);
    expect(coverParts(all, theirs).map((p) => p.billCount)).toEqual([0, 2, 1]);
  });
});

describe('names and saving', () => {
  it('names each part after what is in it', () => {
    const c = built();
    expect(partTitle(c, 0, theirs)).toBe('Drinks and smoke');
    expect(partTitle(c, 1, theirs)).toBe('Everything else');
    expect(partTitle(draftFor('chhoti', []), 0, theirs)).toBe('All their expenses');
    expect(partTitle(toggleBill(c, 0, theirs[0]!, theirs), 0, theirs)).toBe('Daaru');
  });

  it('drops parts with nothing picked, and needs a payer', () => {
    const empty = { ...draftFor('chhoti', []), exceptions: [{ ...EMPTY_RULE, payers: ['nitin'] }] };
    expect(hasPayer(empty)).toBe(false);
    expect(hasPayer(built())).toBe(true);
    const other: Cover = { member: 'apoorv', payers: ['nitin'], exceptions: [] };
    const saved = replaceCover([other, empty], 'chhoti', {
      ...built(),
      exceptions: [...built().exceptions, EMPTY_RULE],
    });
    expect(saved).toEqual([other, built()]);
    expect(replaceCover(saved, 'chhoti', null)).toEqual([other]);
  });
});
