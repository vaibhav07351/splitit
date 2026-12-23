/**
 * Reads one typed line into an expense draft, e.g.
 *   "1300 paragliding video me + vimal"  ->  Rs 1,300, "Paragliding video", Adventure,
 *                                            paid by me, split me + Vimal
 *   "450 lunch vimal paid all"           ->  Rs 450, "Lunch", Food, paid by Vimal, everyone
 * Plain rules, no AI. Nothing is saved from here: the result always goes to a check sheet.
 */
import type { Category } from '@/features/expenses/types/expense';
import { parseRupees } from '@/shared/money/money';

export interface QuickAddMember {
  readonly id: string;
  readonly name: string;
}

export interface QuickAddDraft {
  readonly amountPaise: number;
  readonly title: string;
  readonly category: Category;
  readonly payerId: string;
  /** Who shares the expense, in the order they were named (everyone when nobody was). */
  readonly memberIds: readonly string[];
  /** True when no names were typed and everyone was assumed. */
  readonly assumedEveryone: boolean;
}

export type QuickAddResult =
  | { readonly ok: true; readonly draft: QuickAddDraft }
  | { readonly ok: false; readonly problem: string };

const ME_WORDS = new Set(['me', 'i', 'my', 'mine', 'myself']);
const ALL_WORDS = new Set(['all', 'everyone', 'everybody', 'sab']);
const FILLER = new Set(['+', '&', 'and', ',', 'with', 'for', 'split', 'between', 'rs', 'rs.']);
const PAID_WORDS = new Set(['paid', 'pays', 'payed']);

/** Word -> category. Checked against every title word, first match wins. */
const CATEGORY_WORDS: readonly [Category, readonly string[]][] = [
  ['adventure', ['paragliding', 'rafting', 'trek', 'trekking', 'zipline', 'bungee', 'safari']],
  ['stay', ['hotel', 'room', 'stay', 'hostel', 'airbnb', 'homestay', 'resort']],
  [
    'local_transport',
    ['auto', 'rickshaw', 'tirri', 'cab', 'taxi', 'uber', 'ola', 'rapido', 'metro'],
  ],
  ['travel', ['bus', 'train', 'flight', 'volvo', 'redbus']],
  ['religious', ['prasad', 'temple', 'murti', 'gurudwara', 'candle', 'mandir', 'puja']],
  [
    'snacks',
    ['chai', 'tea', 'coffee', 'water', 'coke', 'sprite', 'softy', 'juice', 'shikanji', 'kinley'],
  ],
  [
    'food',
    [
      'lunch',
      'dinner',
      'breakfast',
      'food',
      'dosa',
      'momo',
      'momos',
      'maggi',
      'roll',
      'subway',
      'burger',
      'pizza',
      'thali',
      'halwa',
      'chaat',
      'aloo',
    ],
  ],
  ['sightseeing', ['zoo', 'sightseeing', 'museum', 'fort', 'lake', 'boating', 'ropeway']],
  ['shopping', ['bracelet', 'magnet', 'shopping', 'souvenir', 'gift', 'clothes']],
  ['entertainment', ['movie', 'cinema', 'game', 'games', 'show']],
  ['fuel', ['petrol', 'diesel', 'fuel', 'cng']],
  ['fees', ['entry', 'ticket', 'tickets', 'parking', 'toll', 'fee']],
];

/** Best guess of a category from the title's words ("other" when nothing matches). */
export function guessCategory(title: string): Category {
  const words = title.toLowerCase().split(/[^a-z]+/);
  for (const [category, keys] of CATEGORY_WORDS) {
    if (words.some((w) => keys.includes(w))) {
      return category;
    }
  }
  return 'other';
}

export function parseQuickAdd(
  line: string,
  members: readonly QuickAddMember[],
  myId: string,
): QuickAddResult {
  const tokens = line
    .replace(/\+/g, ' + ')
    .split(/\s+/)
    .filter((t) => t.length > 0);
  let amountPaise: number | null = null;
  let payerId: string | null = null;
  const named: string[] = [];
  let everyone = false;
  const titleWords: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const word = token.toLowerCase().replace(/[.,!?]+$/, '');
    const next = tokens[i + 1]?.toLowerCase();
    if (amountPaise === null) {
      const amount = parseRupees(token);
      if (amount !== null) {
        amountPaise = amount;
        continue;
      }
    }
    if (FILLER.has(word)) {
      continue;
    }
    if (ALL_WORDS.has(word)) {
      everyone = true;
      continue;
    }
    const person = ME_WORDS.has(word) ? myId : matchMember(word, members);
    if (person) {
      if (next !== undefined && PAID_WORDS.has(next)) {
        payerId = person;
        i += 1; // "vimal paid": the payer, not (only) a sharer
        continue;
      }
      if (!named.includes(person)) {
        named.push(person);
      }
      continue;
    }
    titleWords.push(token);
  }

  if (amountPaise === null) {
    return { ok: false, problem: 'Start with the amount, e.g. "1300 paragliding video".' };
  }
  const title = capitalise(titleWords.join(' ').trim());
  if (!title) {
    return { ok: false, problem: 'Add what it was for, e.g. "1300 paragliding video".' };
  }
  const assumedEveryone = named.length === 0 && !everyone;
  const memberIds = everyone || assumedEveryone ? members.map((m) => m.id) : named;
  return {
    ok: true,
    draft: {
      amountPaise,
      title,
      category: guessCategory(title),
      payerId: payerId ?? myId,
      memberIds,
      assumedEveryone,
    },
  };
}

/** A member whose name (or its first word) is this word, ignoring case. */
function matchMember(word: string, members: readonly QuickAddMember[]): string | null {
  const exact = members.find((m) => m.name.toLowerCase() === word);
  if (exact) {
    return exact.id;
  }
  const byFirst = members.filter((m) => m.name.toLowerCase().split(/\s+/)[0] === word);
  return byFirst.length === 1 ? byFirst[0]!.id : null;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
