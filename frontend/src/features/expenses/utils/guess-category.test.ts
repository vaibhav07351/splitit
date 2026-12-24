import { describe, expect, it } from '@jest/globals';

import { CATEGORIES, type Category, type Expense } from '@/features/expenses/types/expense';
import {
  guessCategory,
  learnCategories,
  orderCategories,
} from '@/features/expenses/utils/guess-category';

function spent(title: string, category: Category, day: string): Expense {
  return {
    id: `e_${title}_${day}`,
    groupId: 'g',
    kind: 'shared',
    title,
    category,
    amountPaise: 100,
    splitMethod: 'equal',
    spentAt: `${day}T08:00:00.000Z`,
    note: '',
    payers: [],
    shares: [],
    createdByMember: 'm',
    version: 1,
    serverSeq: 1,
    deleted: false,
  };
}

describe('guessCategory', () => {
  it.each([
    ['Bus Delhi to Nainital', 'travel'],
    ['auto to movie', 'local_transport'],
    ['Stay room', 'stay'],
    ['murti hanuman', 'religious'],
    ['Doomsday movie', 'entertainment'],
    ['Beer', 'drinks'],
    ['Gas', 'fuel'],
    ['something else', 'other'],
    ['', 'other'],
  ])('%s -> %s', (title, category) => {
    expect(guessCategory(title)).toBe(category);
  });
});

describe('learning from past expenses', () => {
  const history = learnCategories([
    spent('Chips', 'food', '2026-12-20'),
    spent('Kasol cafe', 'food', '2026-12-19'),
    spent('Kasol bike', 'adventure', '2026-12-20'),
    spent('Bike rent', 'local_transport', '2026-12-18'),
    spent('Bike rent', 'adventure', '2026-12-21'),
    spent('Tip', 'other', '2026-12-21'),
  ]);

  it('files a name the way it was filed last time, even against the built-in words', () => {
    expect(guessCategory('chips ', history)).toBe('food');
    expect(guessCategory('Bike rent', history)).toBe('adventure');
  });

  it('uses a learned word only when it always meant one thing', () => {
    expect(guessCategory('Sunset cafe', history)).toBe('food');
    expect(guessCategory('Kasol walk', history)).toBe('other');
    expect(guessCategory('Tip', history)).toBe('other');
  });
});

describe('orderCategories', () => {
  it('puts the most used first and keeps Other last', () => {
    const order = orderCategories([], { fuel: 5, stay: 2, other: 9 });
    expect(order.slice(0, 3)).toEqual(['fuel', 'stay', 'food']);
    expect(order[order.length - 1]).toBe('other');
    expect([...order].sort()).toEqual([...CATEGORIES].sort());
  });

  it('keeps an arranged order in front of the most used', () => {
    expect(orderCategories(['fees', 'drinks'], { fuel: 5 }).slice(0, 3)).toEqual([
      'fees',
      'drinks',
      'fuel',
    ]);
  });
});
