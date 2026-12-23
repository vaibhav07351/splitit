import { describe, expect, it } from '@jest/globals';

import type { Category, Expense } from '@/features/expenses/types/expense';
import { settleUp, tripReport } from '@/features/report/utils/trip-report';
import { split } from '@/shared/money/ledger';

let seq = 0;

function shared(
  title: string,
  category: Category,
  total: number,
  payer: string,
  members: string[],
): Expense {
  const result = split(
    total,
    'equal',
    members.map((member) => ({ member })),
    payer,
  );
  if (!result.ok) {
    throw new Error(result.error);
  }
  seq += 1;
  return {
    id: `e_${seq}`,
    groupId: 'g',
    kind: 'shared',
    title,
    category,
    amountPaise: total,
    splitMethod: 'equal',
    spentAt: '2026-12-20T08:00:00.000Z',
    note: '',
    payers: [{ member: payer, amount: total, weight: 0 }],
    shares: [...result.portions],
    createdByMember: payer,
    version: 1,
    serverSeq: seq,
    deleted: false,
  };
}

const all = ['vaibhav', 'vimal', 'ansh', 'singh'];

// The running example: the Nainital slice after adding the paragliding video.
const nainital: Expense[] = [
  shared('Bus Delhi to Nainital', 'travel', 420000, 'vaibhav', all),
  shared('Stay room', 'stay', 96000, 'singh', all),
  shared('Food', 'food', 181500, 'singh', all),
  shared('Bhimtal', 'sightseeing', 350000, 'ansh', all),
  shared('Subway', 'food', 105300, 'vimal', all),
  shared('Paragliding', 'adventure', 400000, 'vimal', ['vaibhav', 'vimal']),
  shared('Bus Nainital to Noida', 'travel', 369100, 'vimal', ['vimal', 'vaibhav', 'ansh']),
  shared('Egg roll', 'food', 8000, 'ansh', ['ansh', 'singh']),
  shared('Paragliding video + photos', 'adventure', 130000, 'vaibhav', ['vaibhav', 'vimal']),
  {
    ...shared('Bracelet', 'shopping', 5000, 'vaibhav', ['vaibhav']),
    kind: 'personal',
  },
];

describe('tripReport (Vaibhav on the Nainital trip)', () => {
  const report = tripReport(nainital, 'vaibhav');

  it('adds up what the trip really cost him', () => {
    expect(report.sharesPaise).toBe(676233);
    expect(report.personalPaise).toBe(5000);
    expect(report.realSpendPaise).toBe(681233);
    expect(report.paidUpfrontPaise).toBe(555000);
  });

  it('puts Adventure first, as the biggest category', () => {
    expect(report.byCategory.map((c) => [c.category, c.amountPaise])).toEqual([
      ['adventure', 265000],
      ['travel', 228033],
      ['sightseeing', 87500],
      ['food', 71700],
      ['stay', 24000],
      ['shopping', 5000],
    ]);
  });

  it('keeps personal spending out of the group totals', () => {
    expect(report.groupTotalPaise).toBe(2059900);
    expect(report.groupShares.vaibhav).toBe(676233);
    expect(report.groupShares.singh).toBe(292200);
  });

  it('ignores deleted expenses', () => {
    const withDeleted = [...nainital, { ...nainital[0]!, id: 'e_gone', deleted: true }];
    expect(tripReport(withDeleted, 'vaibhav').realSpendPaise).toBe(681233);
  });
});

describe('settleUp', () => {
  it('matches the server: three transfers, all to Vimal', () => {
    const result = settleUp(all, nainital, []);
    expect(result.balances).toEqual({
      vaibhav: -126233,
      vimal: 198166,
      ansh: -57233,
      singh: -14700,
    });
    expect(result.plan).toEqual([
      { from: 'vaibhav', to: 'vimal', amount: 126233 },
      { from: 'ansh', to: 'vimal', amount: 57233 },
      { from: 'singh', to: 'vimal', amount: 14700 },
    ]);
  });

  it('counts recorded payments', () => {
    const paid = {
      id: 'st_1',
      groupId: 'g',
      fromMember: 'vaibhav',
      toMember: 'vimal',
      amountPaise: 126233,
      paidAt: '2026-12-21T10:00:00.000Z',
      note: '',
      createdByMember: 'vaibhav',
      version: 1,
      serverSeq: 99,
      deleted: false,
    };
    const result = settleUp(all, nainital, [paid]);
    expect(result.balances.vaibhav).toBe(0);
    expect(result.plan).toHaveLength(2);
  });
});
