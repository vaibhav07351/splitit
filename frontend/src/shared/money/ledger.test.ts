import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  balances,
  coverTransfers,
  settlePlan,
  split,
  type Cover,
  type LedgerExpense,
  type LedgerSettlement,
  type SplitError,
  type SplitMethod,
  type Transfer,
} from '@/shared/money/ledger';

interface Fixtures {
  splits: {
    name: string;
    total: number;
    method: SplitMethod;
    payer: string;
    parts: { member: string; weight?: number }[];
    expect?: number[];
    error?: SplitError;
  }[];
  groups: {
    name: string;
    members: string[];
    expenses: LedgerExpense[];
    settlements: LedgerSettlement[];
    expectBalances: Record<string, number>;
    expectPlan: Transfer[];
  }[];
  covers: {
    name: string;
    members: string[];
    covers: Cover[];
    bills: { id: string; category: string; total: number; payer: string; between: string[] }[];
    expectTransfers: Transfer[];
    expectBalances: Record<string, number>;
    expectPlan: Transfer[];
  }[];
}

// The same file the Go ledger tests read: phone and server must agree on every case.
const FIXTURES_PATH = join(__dirname, '..', '..', '..', '..', 'fixtures', 'ledger-cases.json');
// A fixed path inside the repo, not user input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const fixtures = JSON.parse(readFileSync(FIXTURES_PATH, 'utf8')) as Fixtures;

describe('split (shared cases)', () => {
  it.each(fixtures.splits.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const result = split(c.total, c.method, c.parts, c.payer);
    if (c.error) {
      expect(result).toEqual({ ok: false, error: c.error });
      return;
    }
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.portions.map((p) => p.amount)).toEqual(c.expect);
    }
  });
});

describe('balances and settle plan (shared cases)', () => {
  it.each(fixtures.groups.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const b = balances(c.members, c.expenses, c.settlements);
    expect(b).toEqual(c.expectBalances);
    expect(settlePlan(b)).toEqual(c.expectPlan);
  });
});

describe('covering someone (shared cases)', () => {
  it.each(fixtures.covers.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const bills = c.bills.map((b) => {
      const parts = b.between.map((member) => ({ member }));
      const result = split(b.total, 'equal', parts, b.payer);
      if (!result.ok) {
        throw new Error(`split failed: ${result.error}`);
      }
      return { ...b, payers: [{ member: b.payer, amount: b.total }], shares: result.portions };
    });
    const moved = coverTransfers(c.covers, bills);
    expect(moved).toEqual(c.expectTransfers);
    const b = balances(c.members, bills, moved);
    expect(b).toEqual(c.expectBalances);
    expect(settlePlan(b)).toEqual(c.expectPlan);
  });
});

describe('invariants on random groups', () => {
  it('always adds up, sums to zero and settles everyone', () => {
    let seed = 42;
    const rand = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const members = ['a', 'b', 'c', 'd', 'e'];
    for (let round = 0; round < 300; round++) {
      const expenses: LedgerExpense[] = [];
      for (let i = 0; i < 1 + rand(10); i++) {
        const total = 1 + rand(10_000_000);
        const payer = members[rand(members.length)]!;
        const inSplit = members.filter(() => rand(2) === 0);
        const parts = (inSplit.length ? inSplit : [payer]).map((m) => ({
          member: m,
          weight: 1 + rand(4),
        }));
        const result = split(total, rand(2) ? 'equal' : 'shares', parts, payer);
        if (!result.ok) {
          throw new Error(`split failed: ${result.error}`);
        }
        expect(result.portions.reduce((s, p) => s + p.amount, 0)).toBe(total);
        expenses.push({ payers: [{ member: payer, amount: total }], shares: result.portions });
      }
      const b = balances(members, expenses, []);
      expect(Object.values(b).reduce((s, v) => s + v, 0)).toBe(0);
      const plan = settlePlan(b);
      expect(plan.length).toBeLessThanOrEqual(members.length - 1);
      const after = balances(members, expenses, plan);
      expect(Object.values(after).every((v) => v === 0)).toBe(true);
    }
  });
});
