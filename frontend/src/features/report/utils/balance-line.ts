import type { SettleUp } from '@/features/report/utils/trip-report';
import { formatRupees } from '@/shared/money/money';
import { personWords, type Names } from '@/shared/utils/person-words';

export interface BalanceLine {
  readonly text: string;
  /** The same without the amount, for when money is hidden: "You owe Nitin". */
  readonly short: string;
  /** Good or bad for you when you are part of it, else for the person shown. */
  readonly tone: 'owe' | 'owed';
}

/** "You owe Nitin Rs 2,964.79", "Nitin gets back Rs 3,220.54 from 2 people". */
export function balanceLine(settle: SettleUp, member: string, names: Names): BalanceLine {
  const balance = settle.balances[member] ?? 0;
  const { isYou, name } = personWords(member, names);
  const who = isYou ? 'You' : name;
  if (balance === 0) {
    const text = isYou ? "You're all settled" : `${name} is all settled`;
    return { text, short: text, tone: 'owed' };
  }
  const owes = balance < 0;
  const amount = formatRupees(Math.abs(balance));
  const transfers = settle.plan.filter((t) => t.from === member || t.to === member);
  const only = transfers.length === 1 ? transfers[0] : undefined;
  if (only) {
    const from = personWords(only.from, names);
    const to = personWords(only.to, names);
    const short = `${from.isYou ? 'You owe' : `${from.name} owes`} ${to.name}`;
    return {
      text: `${short} ${amount}`,
      short,
      tone: from.isYou || (owes && !to.isYou) ? 'owe' : 'owed',
    };
  }
  const people = `${transfers.length} people`;
  if (owes) {
    const verb = `${who} ${isYou ? 'owe' : 'owes'}`;
    return { text: `${verb} ${amount} to ${people}`, short: `${verb} ${people}`, tone: 'owe' };
  }
  return {
    text: `${who} ${isYou ? 'get' : 'gets'} back ${amount} from ${people}`,
    short: `${people} owe ${name}`,
    tone: 'owed',
  };
}
