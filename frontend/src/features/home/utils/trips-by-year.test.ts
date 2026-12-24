import { describe, expect, it } from '@jest/globals';

import type { Expense, Settlement } from '@/features/expenses/types/expense';
import type { ListedGroup } from '@/features/groups/types/group';
import { tripsByYear, type TripPeople, type TripRecord } from '@/features/home/utils/trips-by-year';
import { formatRupees } from '@/shared/money/money';

const ME = 'm_vaibhav';

function trip(id: string, name: string, over: Partial<ListedGroup> = {}): ListedGroup {
  return {
    id,
    name,
    startsOn: null,
    endsOn: null,
    currency: 'INR',
    covers: [],
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    myMemberId: ME,
    lastSeq: 0,
    ...over,
  };
}

/** A shared expense on a local day (noon, so no time zone moves it) with my share. */
function spend(
  groupId: string,
  day: string,
  myShare: number,
  over: Partial<Expense> = {},
): Expense {
  return {
    id: `e_${groupId}_${day}_${myShare}`,
    groupId,
    kind: 'shared',
    title: 'x',
    category: 'food',
    amountPaise: myShare * 2,
    splitMethod: 'equal',
    spentAt: new Date(`${day}T12:00:00`).toISOString(),
    note: '',
    payers: [{ member: 'm_vimal', amount: myShare * 2, weight: 0 }],
    shares: [
      { member: ME, amount: myShare, weight: 1 },
      { member: 'm_vimal', amount: myShare, weight: 1 },
    ],
    createdByMember: 'm_vimal',
    version: 1,
    serverSeq: 1,
    deleted: false,
    ...over,
  };
}

const record = (...expenses: Expense[]): TripRecord => ({ expenses, settlements: [] });
const people = (names: Record<string, string>): TripPeople => ({
  names,
  active: Object.keys(names),
});

describe('tripsByYear', () => {
  const groups = [
    trip('g_goa', 'Goa', { createdAt: '2025-03-10T10:00:00.000Z' }),
    trip('g_nainital', 'Nainital trip'),
    trip('g_rishikesh', 'Rishikesh', { createdAt: '2026-10-01T10:00:00.000Z' }),
  ];
  const expenses = {
    g_nainital: record(
      spend('g_nainital', '2026-12-22', 30000),
      spend('g_nainital', '2026-12-20', 35000),
    ),
    g_rishikesh: record(
      spend('g_rishikesh', '2026-10-05', 200000),
      spend('g_rishikesh', '2026-10-07', 120000),
    ),
    g_goa: record(spend('g_goa', '2025-03-14', 500000), spend('g_goa', '2025-03-17', 340000)),
  };

  it('groups trips by year, newest first, with counts and what each cost me', () => {
    const o = tripsByYear(groups, expenses, {});
    expect(o).toMatchObject({ tripCount: 3, dayCount: 3 + 3 + 4, totalPaise: 1225000 });
    expect(o.years.map((y) => [y.year, y.tripCount, y.totalPaise])).toEqual([
      [2026, 2, 385000],
      [2025, 1, 840000],
    ]);
    expect(o.years[0]?.trips.map((t) => [t.name, t.dates, t.spentPaise])).toEqual([
      ['Nainital trip', '20 to 22 Dec', 65000],
      ['Rishikesh', '5 to 7 Oct', 320000],
    ]);
    expect(o.years[1]?.trips[0]?.dates).toBe('14 to 17 Mar');
  });

  it('prefers set dates, and a New Year trip counts in the year it starts', () => {
    const newYear = trip('g_ny', 'Manali', { startsOn: '2025-12-30', endsOn: '2026-01-02' });
    const o = tripsByYear([newYear], { g_ny: record(spend('g_ny', '2026-01-01', 1000)) }, {});
    expect(o.years.map((y) => y.year)).toEqual([2025]);
    expect(o.years[0]?.trips[0]).toMatchObject({
      dates: '30 Dec to 2 Jan',
      day: 30,
      month: 'Dec',
      days: 4,
    });
  });

  it('shows a trip with no dates and no expenses by when it was created', () => {
    const o = tripsByYear([trip('g_new', 'Shimla')], {}, { g_new: people({ [ME]: 'You' }) });
    expect(o.years[0]).toMatchObject({ year: 2026, tripCount: 1, totalPaise: 0 });
    expect(o.years[0]?.trips[0]).toMatchObject({
      dates: '',
      day: null,
      month: 'Dec',
      days: null,
      peopleCount: 1,
      companions: [],
      topCategory: null,
      balance: null,
      hasExpenses: false,
      spentPaise: 0,
    });
  });

  it('counts my personal spends, not deleted expenses or personal spends of others', () => {
    const mine = spend('g_nainital', '2026-12-21', 0, {
      id: 'e_bracelet',
      kind: 'personal',
      amountPaise: 5000,
      createdByMember: ME,
      shares: [{ member: ME, amount: 5000, weight: 1 }],
    });
    const theirs = spend('g_nainital', '2026-12-21', 0, {
      id: 'e_their_cap',
      kind: 'personal',
      amountPaise: 9000,
      createdByMember: 'm_vimal',
      shares: [{ member: 'm_vimal', amount: 9000, weight: 1 }],
    });
    const gone = spend('g_nainital', '2026-12-21', 77700, { id: 'e_gone', deleted: true });
    const o = tripsByYear(
      [trip('g_nainital', 'Nainital trip')],
      { g_nainital: record(...expenses.g_nainital.expenses, mine, theirs, gone) },
      {},
    );
    expect(o.totalPaise).toBe(65000 + 5000);
  });

  it('says who came, the biggest spend and where I stand after payments', () => {
    const paidBack: Settlement = {
      id: 'st_1',
      groupId: 'g_nainital',
      fromMember: ME,
      toMember: 'm_vimal',
      amountPaise: 15000,
      paidAt: '2026-12-23T10:00:00.000Z',
      note: '',
      createdByMember: ME,
      version: 1,
      serverSeq: 3,
      deleted: false,
    };
    const bus = spend('g_nainital', '2026-12-20', 90000, { id: 'e_bus', category: 'travel' });
    const nainital = {
      expenses: [...expenses.g_nainital.expenses, bus],
      settlements: [paidBack],
    };
    const names = { [ME]: 'You', m_vimal: 'Vimal', m_left: 'Ansh' };
    const o = tripsByYear(
      [trip('g_nainital', 'Nainital trip')],
      { g_nainital: nainital },
      { g_nainital: { names, active: [ME, 'm_vimal'] } },
    );
    expect(o.years[0]?.trips[0]).toMatchObject({
      days: 3,
      peopleCount: 2,
      companions: ['Vimal'],
      topCategory: 'travel',
      balance: {
        text: `You owe Vimal ${formatRupees(65000 + 90000 - 15000)}`,
        short: 'You owe Vimal',
        tone: 'owe',
      },
    });
  });

  it('leaves out people and balance until this phone knows who is in the trip', () => {
    const o = tripsByYear([trip('g_nainital', 'Nainital trip')], expenses, {});
    expect(o.years[0]?.trips[0]).toMatchObject({ peopleCount: null, balance: null });
  });
});
