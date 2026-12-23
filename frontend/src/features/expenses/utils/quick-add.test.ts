import { describe, expect, it } from '@jest/globals';

import { guessCategory, parseQuickAdd } from '@/features/expenses/utils/quick-add';

const members = [
  { id: 'm_vaibhav', name: 'Vaibhav Singh' },
  { id: 'm_vimal', name: 'Vimal Verma' },
  { id: 'm_ansh', name: 'Ansh Kumar' },
  { id: 'm_singh', name: 'Singh' },
];
const ME = 'm_vaibhav';

describe('parseQuickAdd', () => {
  it('reads the running example', () => {
    expect(parseQuickAdd('1300 paragliding video me + vimal', members, ME)).toEqual({
      ok: true,
      draft: {
        amountPaise: 130000,
        title: 'Paragliding video',
        category: 'adventure',
        payerId: ME,
        memberIds: [ME, 'm_vimal'],
        assumedEveryone: false,
      },
    });
  });

  it('understands who paid and "all"', () => {
    const result = parseQuickAdd('450 lunch vimal paid all', members, ME);
    expect(result.ok && result.draft).toMatchObject({
      amountPaise: 45000,
      title: 'Lunch',
      category: 'food',
      payerId: 'm_vimal',
      memberIds: ['m_vaibhav', 'm_vimal', 'm_ansh', 'm_singh'],
      assumedEveryone: false,
    });
  });

  it('assumes everyone when nobody is named, and says so', () => {
    const result = parseQuickAdd('Rs 1,815 food', members, ME);
    expect(result.ok && result.draft.assumedEveryone).toBe(true);
    expect(result.ok && result.draft.amountPaise).toBe(181500);
  });

  it('accepts paise and full names, and ignores case', () => {
    const result = parseQuickAdd('45.75 Aloo chaat ANSH and Singh', members, ME);
    expect(result.ok && result.draft).toMatchObject({
      amountPaise: 4575,
      title: 'Aloo chaat',
      memberIds: ['m_ansh', 'm_singh'],
    });
  });

  it('keeps words that are not members in the title', () => {
    const result = parseQuickAdd('120 prasad temple me', members, ME);
    expect(result.ok && result.draft).toMatchObject({
      title: 'Prasad temple',
      category: 'religious',
    });
  });

  it('explains what is missing', () => {
    expect(parseQuickAdd('paragliding video', members, ME)).toMatchObject({ ok: false });
    expect(parseQuickAdd('1300 me vimal', members, ME)).toMatchObject({ ok: false });
  });
});

describe('guessCategory', () => {
  it.each([
    ['Bus Delhi to Nainital', 'travel'],
    ['auto to movie', 'local_transport'],
    ['Stay room', 'stay'],
    ['murti hanuman', 'religious'],
    ['Doomsday movie', 'entertainment'],
    ['something else', 'other'],
  ])('%s -> %s', (title, category) => {
    expect(guessCategory(title)).toBe(category);
  });
});
