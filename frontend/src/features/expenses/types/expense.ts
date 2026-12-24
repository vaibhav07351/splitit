import { z } from 'zod';

/** Categories a person can pick, in the order they are offered (same list as the server). */
export const CATEGORIES = [
  'food',
  'drinks',
  'snacks',
  'stay',
  'fuel',
  'travel',
  'local_transport',
  'sightseeing',
  'adventure',
  'shopping',
  'entertainment',
  'religious',
  'fees',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  food: 'Food',
  drinks: 'Drinks and smoke',
  snacks: 'Tea and snacks',
  stay: 'Stay',
  fuel: 'Fuel',
  travel: 'Travel',
  local_transport: 'Local transport',
  sightseeing: 'Sightseeing',
  adventure: 'Adventure',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  religious: 'Temple and prasad',
  fees: 'Fees and tickets',
  other: 'Other',
};

const portionSchema = z.object({
  member: z.string().min(1),
  weight: z.number().int().optional().default(0),
  amount: z.number().int().optional().default(0),
});

export const expenseSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  kind: z.enum(['shared', 'personal']),
  title: z.string(),
  // One this version doesn't know (added in a newer app) reads as Other, so the trip still opens.
  category: z.enum(CATEGORIES).catch('other'),
  amountPaise: z.number().int(),
  splitMethod: z.enum(['equal', 'exact', 'percent', 'shares']),
  spentAt: z.string(),
  note: z.string(),
  payers: z.array(portionSchema),
  shares: z.array(portionSchema),
  createdByMember: z.string(),
  version: z.number().int(),
  serverSeq: z.number().int(),
  deleted: z.boolean(),
});

/** One bill as the server stores it. Payers and shares always add up to amountPaise. */
export type Expense = z.infer<typeof expenseSchema>;

export const settlementSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  fromMember: z.string(),
  toMember: z.string(),
  amountPaise: z.number().int(),
  paidAt: z.string(),
  note: z.string(),
  createdByMember: z.string(),
  version: z.number().int(),
  serverSeq: z.number().int(),
  deleted: z.boolean(),
});

/** A payment one member made to another outside the app. */
export type Settlement = z.infer<typeof settlementSchema>;

export const changesSchema = z.object({
  expenses: z.array(expenseSchema),
  settlements: z.array(settlementSchema),
  cursor: z.number().int(),
  hasMore: z.boolean(),
});

export type Changes = z.infer<typeof changesSchema>;

/** What the phone sends to create or edit an expense (the server computes the shares). */
export interface ExpenseInput {
  readonly kind: 'shared' | 'personal';
  readonly title: string;
  readonly category: Category;
  readonly amountPaise: number;
  readonly splitMethod: 'equal' | 'exact' | 'percent' | 'shares';
  readonly spentAt: string;
  readonly note: string;
  readonly payers: readonly { member: string; amount: number }[];
  readonly parts: readonly { member: string; weight?: number }[];
}

export interface SettlementInput {
  readonly fromMember: string;
  readonly toMember: string;
  readonly amountPaise: number;
  readonly paidAt: string;
  readonly note: string;
}
