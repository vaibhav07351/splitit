import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Category, Expense } from '@/features/expenses/types/expense';
import { tripInsights } from '@/features/report/utils/trip-insights';
import { costOfEach, settleUp, tripReport } from '@/features/report/utils/trip-report';
import { tableRows, tableTotals } from '@/features/report/utils/trip-table';
import { split, type Cover } from '@/shared/money/ledger';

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
  const report = tripReport(nainital, 'vaibhav', []);

  it('adds up what the trip really cost him', () => {
    expect(report.sharesPaise).toBe(676233);
    expect(report.personalPaise).toBe(5000);
    expect(report.realSpendPaise).toBe(681233);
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
    expect(report.people.map((p) => [p.member, p.paidPaise, p.sharePaise])).toEqual([
      ['vaibhav', 550000, 676233],
      ['vimal', 874400, 676234],
      ['ansh', 358000, 415233],
      ['singh', 277500, 292200],
    ]);
  });

  it('ignores deleted expenses', () => {
    const withDeleted = [...nainital, { ...nainital[0]!, id: 'e_gone', deleted: true }];
    expect(tripReport(withDeleted, 'vaibhav', []).realSpendPaise).toBe(681233);
  });
});

describe('settleUp', () => {
  it('matches the server: three transfers, all to Vimal', () => {
    const result = settleUp(all, nainital, [], []);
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
    const result = settleUp(all, nainital, [paid], []);
    expect(result.balances.vaibhav).toBe(0);
    expect(result.plan).toHaveLength(2);
  });
});

/** The owner's Excel trip, from the fixtures the server's tests read too. */
interface CoverCase {
  members: string[];
  covers: Cover[];
  bills: {
    id: string;
    title: string;
    category: Category;
    total: number;
    payer: string;
    between: string[];
  }[];
}
const FIXTURES = join(__dirname, '..', '..', '..', '..', '..', 'fixtures', 'ledger-cases.json');
// A fixed path inside the repo, not user input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const excel = (JSON.parse(readFileSync(FIXTURES, 'utf8')) as { covers: CoverCase[] }).covers[0]!;
const excelTrip = excel.bills.map((b) => shared(b.title, b.category, b.total, b.payer, b.between));

describe('the Excel trip, with Chhoti covered', () => {
  const report = tripReport(excelTrip, 'vaibhav', excel.covers);

  it('adds what Vaibhav pays for Chhoti to what the trip cost him', () => {
    expect(report.sharesPaise).toBe(712541);
    expect(report.covering).toEqual([{ member: 'chhoti', amountPaise: 350438 }]);
    expect(report.realSpendPaise).toBe(1062979);
    expect(report.groupTotalPaise).toBe(3403500);
  });

  it('costs Chhoti nothing', () => {
    const theirs = tripReport(excelTrip, 'chhoti', excel.covers);
    expect(theirs.coveredPaise).toBe(889207);
    expect(theirs.realSpendPaise).toBe(0);
  });

  it('puts paid, share and covering side by side for everyone', () => {
    expect(report.people).toEqual([
      person('vaibhav', 766500, 712541, 350438, 0),
      person('nitin', 1761700, 900876, 538769, 0),
      person('apoorv', 875300, 900876, 0, 0),
      person('chhoti', 0, 889207, 0, 889207),
    ]);
  });

  it('says what the trip cost each person, the same as their own report, adding up to it all', () => {
    const costs = costOfEach(report, 'vaibhav');
    expect(costs).toEqual([
      { member: 'vaibhav', costPaise: 1062979 },
      { member: 'nitin', costPaise: 1439645 },
      { member: 'apoorv', costPaise: 900876 },
      { member: 'chhoti', costPaise: 0 },
    ]);
    for (const { member, costPaise } of costs) {
      expect(tripReport(excelTrip, member, excel.covers).realSpendPaise).toBe(costPaise);
    }
    expect(costs.reduce((sum, c) => sum + c.costPaise, 0)).toBe(report.groupTotalPaise);
  });

  it('leaves two payments, both to Nitin', () => {
    expect(settleUp(excel.members, excelTrip, [], excel.covers).plan).toEqual([
      { from: 'vaibhav', to: 'nitin', amount: 296479 },
      { from: 'apoorv', to: 'nitin', amount: 25576 },
    ]);
  });

  it('finds the facts worth a glance', () => {
    const dates = { startsOn: '2026-12-19', endsOn: '2026-12-21' };
    expect(tripInsights(excelTrip, report, 'vaibhav', dates)).toEqual({
      topPayer: { member: 'nitin', percent: 52 },
      biggest: { title: 'Hotel', amountPaise: 750000 },
      skipped: { count: 5, amountPaise: 565000 },
      perDay: { days: 3, amountPaise: 354326 },
    });
  });

  it('has nothing to say per day without dates when all was spent in one day', () => {
    const none = { startsOn: null, endsOn: null };
    expect(tripInsights(excelTrip, report, 'vaibhav', none).perDay).toBeNull();
    expect(tripInsights([], tripReport([], 'vaibhav', []), 'vaibhav', none)).toEqual({
      topPayer: null,
      biggest: null,
      skipped: null,
      perDay: null,
    });
  });

  it('re-adds the table when drinks are left out, the total the spreadsheet got wrong', () => {
    const rows = tableRows(excelTrip);
    expect(rows).toHaveLength(24);
    expect(tableTotals(rows).share.chhoti).toBe(889207);
    const sober = tableTotals(rows.filter((r) => r.category !== 'drinks'));
    expect(sober.totalPaise).toBe(2838500);
    expect(sober.share.chhoti).toBe(700875);
    expect(sober.paid.nitin).toBe(1196700);
  });
});

function person(
  member: string,
  paidPaise: number,
  sharePaise: number,
  coveringPaise: number,
  coveredPaise: number,
) {
  return { member, paidPaise, sharePaise, coveringPaise, coveredPaise };
}
