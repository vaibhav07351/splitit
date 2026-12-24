/**
 * Picks a category from an expense's name, so it is already right when the person looks. What
 * they chose before for the same name wins, then the built-in words, then words learned from
 * their own trips.
 */
import { CATEGORIES, type Category, type Expense } from '@/features/expenses/types/expense';

/** Word -> category. Checked against every word of the name, first match wins. */
const CATEGORY_WORDS: readonly [Category, readonly string[]][] = [
  [
    'adventure',
    ['paragliding', 'rafting', 'trek', 'trekking', 'zipline', 'bungee', 'safari', 'camping'],
  ],
  ['stay', ['hotel', 'room', 'stay', 'hostel', 'airbnb', 'homestay', 'resort', 'oyo']],
  [
    'local_transport',
    ['auto', 'rickshaw', 'tirri', 'cab', 'taxi', 'uber', 'ola', 'rapido', 'metro', 'scooty'],
  ],
  ['travel', ['bus', 'train', 'flight', 'volvo', 'redbus']],
  ['religious', ['prasad', 'temple', 'murti', 'gurudwara', 'candle', 'mandir', 'puja']],
  [
    'drinks',
    [
      'beer',
      'daaru',
      'daru',
      'wine',
      'whisky',
      'whiskey',
      'rum',
      'vodka',
      'cigarette',
      'cigarettes',
      'connect',
      'hookah',
    ],
  ],
  [
    'snacks',
    [
      'chai',
      'tea',
      'coffee',
      'water',
      'coke',
      'sprite',
      'softy',
      'juice',
      'shikanji',
      'kinley',
      'chips',
    ],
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
      'siddu',
      'cake',
    ],
  ],
  ['sightseeing', ['zoo', 'sightseeing', 'museum', 'fort', 'palace', 'lake', 'boating', 'ropeway']],
  ['shopping', ['bracelet', 'magnet', 'shopping', 'souvenir', 'gift', 'clothes']],
  ['entertainment', ['movie', 'cinema', 'game', 'games', 'show', 'bowling']],
  ['fuel', ['petrol', 'diesel', 'fuel', 'cng', 'gas']],
  ['fees', ['entry', 'ticket', 'tickets', 'parking', 'toll', 'fee']],
];

/** What the person's own trips teach: how often each category is used, and for which names. */
export interface CategoryHistory {
  readonly uses: Readonly<Partial<Record<Category, number>>>;
  /** Whole name -> the category last used for it. */
  readonly byName: ReadonlyMap<string, Category>;
  /** Word -> its category, only for words always filed the same way. */
  readonly byWord: ReadonlyMap<string, Category>;
}

export const NO_HISTORY: CategoryHistory = { uses: {}, byName: new Map(), byWord: new Map() };

/** Shorter words ("to", "in") say nothing about the category. */
const MIN_WORD = 3;

const nameKey = (name: string): string => name.trim().toLowerCase();
const wordsOf = (name: string): string[] => nameKey(name).split(/[^a-z]+/);

export function learnCategories(expenses: readonly Expense[]): CategoryHistory {
  const uses: Partial<Record<Category, number>> = {};
  const byName = new Map<string, Category>();
  const wordCategories = new Map<string, Set<Category>>();
  // Oldest first, so the latest choice for a name is the one that stays.
  for (const e of [...expenses].sort((a, b) => a.spentAt.localeCompare(b.spentAt))) {
    uses[e.category] = (uses[e.category] ?? 0) + 1;
    if (e.category === 'other') {
      continue; // "Other" is what an unknown name gets, not something it teaches
    }
    byName.set(nameKey(e.title), e.category);
    for (const word of wordsOf(e.title).filter((w) => w.length >= MIN_WORD)) {
      wordCategories.set(word, (wordCategories.get(word) ?? new Set()).add(e.category));
    }
  }
  const byWord = new Map<string, Category>();
  for (const [word, categories] of wordCategories) {
    const [only, second] = [...categories];
    if (only && !second) {
      byWord.set(word, only);
    }
  }
  return { uses, byName, byWord };
}

/** Best guess of a category from the name ("other" when nothing matches). */
export function guessCategory(name: string, history: CategoryHistory = NO_HISTORY): Category {
  const known = history.byName.get(nameKey(name));
  if (known) {
    return known;
  }
  const words = wordsOf(name);
  const builtIn = CATEGORY_WORDS.find(([, keys]) => words.some((w) => keys.includes(w)));
  if (builtIn) {
    return builtIn[0];
  }
  const learned = words.find((w) => history.byWord.has(w));
  return (learned && history.byWord.get(learned)) || 'other';
}

/**
 * The order the categories are offered in: the ones the person arranged first, then the most
 * used. "Other" stays last unless they placed it.
 */
export function orderCategories(
  arranged: readonly Category[],
  uses: CategoryHistory['uses'],
): Category[] {
  const rank = (c: Category): number => (c === 'other' ? -1 : (uses[c] ?? 0));
  const rest = CATEGORIES.filter((c) => !arranged.includes(c));
  // Array sort is stable: equally used categories keep the standard order.
  return [...arranged, ...rest.sort((a, b) => rank(b) - rank(a))];
}
