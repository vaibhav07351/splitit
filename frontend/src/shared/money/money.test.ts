import { describe, expect, it } from '@jest/globals';

import { formatRupees, paiseToInput, parseRupees, percentOf, RUPEE } from '@/shared/money/money';

describe('formatRupees', () => {
  it.each([
    [126233, `${RUPEE}1,262.33`],
    [65000, `${RUPEE}650`],
    [681233, `${RUPEE}6,812.33`],
    [100000000, `${RUPEE}10,00,000`],
    [5, `${RUPEE}0.05`],
    [0, `${RUPEE}0`],
    [-126233, `-${RUPEE}1,262.33`],
  ])('%i paise reads %s', (paise, text) => {
    expect(formatRupees(paise)).toBe(text);
  });

  it('adds a plus sign only when asked', () => {
    expect(formatRupees(65000, { sign: 'always' })).toBe(`+${RUPEE}650`);
    expect(formatRupees(0, { sign: 'always' })).toBe(`${RUPEE}0`);
  });
});

describe('parseRupees', () => {
  it.each([
    ['1300', 130000],
    ['1,300', 130000],
    [`${RUPEE} 45.75`, 4575],
    ['Rs 1230.33', 123033],
    ['1300.5', 130050],
    ['1.005', null],
    ['0', null],
    ['-5', null],
    ['12abc', null],
    ['', null],
    ['10000001', null],
  ])('%s -> %s', (text, paise) => {
    expect(parseRupees(text)).toBe(paise);
  });
});

describe('paiseToInput and percentOf', () => {
  it('round-trips amounts for edit fields', () => {
    expect(paiseToInput(130000)).toBe('1300');
    expect(paiseToInput(4575)).toBe('45.75');
    expect(parseRupees(paiseToInput(123033))).toBe(123033);
  });

  it('rounds percentages and handles zero', () => {
    expect(percentOf(265000, 681233)).toBe(39);
    expect(percentOf(5, 0)).toBe(0);
  });
});
