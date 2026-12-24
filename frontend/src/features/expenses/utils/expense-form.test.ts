import { describe, expect, it } from '@jest/globals';

import type { Expense } from '@/features/expenses/types/expense';
import {
  buildExpenseInput,
  emptyForm,
  exactRemaining,
  formFromExpense,
  type ExpenseForm,
} from '@/features/expenses/utils/expense-form';

const NOW = new Date('2026-12-20T08:04:00.000Z');
const all = ['vaibhav', 'vimal', 'ansh', 'singh'];

function form(over: Partial<ExpenseForm>): ExpenseForm {
  return { ...emptyForm('vaibhav', all, NOW), ...over };
}

describe('buildExpenseInput', () => {
  it('builds the running example: Rs 1,300, me + Vimal, Rs 650 each', () => {
    const result = buildExpenseInput(
      form({
        amountText: '1300',
        title: ' Paragliding video + photos ',
        memberIds: ['vaibhav', 'vimal'],
      }),
      'vaibhav',
      'adventure',
    );
    expect(result).toEqual({
      ok: true,
      perPerson: [65000, 65000],
      input: {
        kind: 'shared',
        title: 'Paragliding video + photos',
        category: 'adventure',
        amountPaise: 130000,
        splitMethod: 'equal',
        spentAt: NOW.toISOString(),
        note: '',
        payers: [{ member: 'vaibhav', amount: 130000 }],
        parts: [{ member: 'vaibhav' }, { member: 'vimal' }],
      },
    });
  });

  it('checks exact amounts add up', () => {
    const bad = buildExpenseInput(
      form({
        amountText: '453.75',
        title: 'Food',
        method: 'exact',
        memberIds: ['vaibhav', 'vimal'],
        exactText: { vaibhav: '400', vimal: '50' },
      }),
      'vaibhav',
      'food',
    );
    expect(bad).toEqual({ ok: false, problem: 'The amounts must add up to the total.' });
    const good = buildExpenseInput(
      form({
        amountText: '453.75',
        title: 'Food',
        method: 'exact',
        memberIds: ['vaibhav', 'vimal'],
        exactText: { vaibhav: '400', vimal: '53.75' },
      }),
      'vaibhav',
      'food',
    );
    expect(good.ok && good.perPerson).toEqual([40000, 5375]);
  });

  it('makes a personal expense mine alone, whatever was picked', () => {
    const result = buildExpenseInput(
      form({ amountText: '50', title: 'Bracelet', personal: true, payerId: 'vimal' }),
      'vaibhav',
      'shopping',
    );
    expect(result.ok && result.input).toMatchObject({
      kind: 'personal',
      payers: [{ member: 'vaibhav', amount: 5000 }],
      parts: [{ member: 'vaibhav' }],
    });
  });

  it('explains what is missing', () => {
    expect(buildExpenseInput(form({ title: 'x' }), 'vaibhav', 'food')).toMatchObject({ ok: false });
    expect(buildExpenseInput(form({ amountText: '10', memberIds: [] }), 'vaibhav', 'food')).toEqual(
      { ok: false, problem: 'Pick who shares it.' },
    );
  });

  it('names an unnamed expense after its category', () => {
    const result = buildExpenseInput(form({ amountText: '860', title: ' ' }), 'vaibhav', 'drinks');
    expect(result.ok && result.input).toMatchObject({
      title: 'Drinks and smoke',
      category: 'drinks',
    });
  });
});

describe('exactRemaining', () => {
  it('says how much is still to be given out, or how much is too much', () => {
    const typed = (vimal: string) =>
      exactRemaining(
        form({
          amountText: '453.75',
          method: 'exact',
          memberIds: ['vaibhav', 'vimal'],
          exactText: { vaibhav: '400', vimal, ansh: '99' },
        }),
      );
    expect(typed('')).toBe(5375);
    expect(typed('53.75')).toBe(0);
    expect(typed('60')).toBe(-625);
  });
});

describe('formFromExpense', () => {
  it('turns a stored exact expense back into what was typed', () => {
    const stored: Expense = {
      id: 'e_1',
      groupId: 'g',
      kind: 'shared',
      title: 'Food',
      category: 'food',
      amountPaise: 45375,
      splitMethod: 'exact',
      spentAt: NOW.toISOString(),
      note: '',
      payers: [{ member: 'singh', amount: 45375, weight: 0 }],
      shares: [
        { member: 'vaibhav', amount: 40000, weight: 40000 },
        { member: 'vimal', amount: 5375, weight: 5375 },
      ],
      createdByMember: 'singh',
      version: 2,
      serverSeq: 9,
      deleted: false,
    };
    const f = formFromExpense(stored);
    expect(f).toMatchObject({
      amountText: '453.75',
      pickedCategory: 'food',
      payerId: 'singh',
      method: 'exact',
      memberIds: ['vaibhav', 'vimal'],
      exactText: { vaibhav: '400', vimal: '53.75' },
    });
    expect(buildExpenseInput(f, 'vaibhav', 'food').ok).toBe(true);
  });
});
