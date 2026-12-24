import { describe, expect, it } from '@jest/globals';

import { balanceLine } from '@/features/report/utils/balance-line';
import { formatRupees } from '@/shared/money/money';

// The Excel trip once Chhoti is covered: Vaibhav (You) and Apoorv both pay Nitin.
const names = { v: 'You', n: 'Nitin', a: 'Apoorv', c: 'Chhoti' };
const settle = {
  balances: { v: -296479, n: 322055, a: -25576, c: 0 },
  plan: [
    { from: 'v', to: 'n', amount: 296479 },
    { from: 'a', to: 'n', amount: 25576 },
  ],
};
const line = (member: string) => balanceLine(settle, member, names);

describe('balanceLine', () => {
  it('speaks to you, and about a friend', () => {
    expect(line('v')).toEqual({
      text: `You owe Nitin ${formatRupees(296479)}`,
      short: 'You owe Nitin',
      tone: 'owe',
    });
    expect(line('a')).toEqual({
      text: `Apoorv owes Nitin ${formatRupees(25576)}`,
      short: 'Apoorv owes Nitin',
      tone: 'owe',
    });
    expect(line('n')).toEqual({
      text: `Nitin gets back ${formatRupees(322055)} from 2 people`,
      short: '2 people owe Nitin',
      tone: 'owed',
    });
    expect(line('c')).toEqual({
      text: 'Chhoti is all settled',
      short: 'Chhoti is all settled',
      tone: 'owed',
    });
  });

  it('takes your side when the other person in it is you', () => {
    const you = (from: string, to: string) => ({
      balances: { [from]: -5000, [to]: 5000 },
      plan: [{ from, to, amount: 5000 }],
    });
    expect(balanceLine(you('v', 'n'), 'n', names)).toEqual({
      text: `You owe Nitin ${formatRupees(5000)}`,
      short: 'You owe Nitin',
      tone: 'owe',
    });
    expect(balanceLine(you('n', 'v'), 'n', names)).toEqual({
      text: `Nitin owes you ${formatRupees(5000)}`,
      short: 'Nitin owes you',
      tone: 'owed',
    });
  });
});
