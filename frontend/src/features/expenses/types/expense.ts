import { z } from 'zod';

/** Categories a person can pick; spending insights group by these (same list as the server). */
export const CATEGORIES = [
  'travel',
  'local_transport',
  'stay',
  'food',
  'snacks',
  'sightseeing',
  'adventure',
  'shopping',
  'entertainment',
  'religious',
  'fuel',
  'fees',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  travel: 'Travel',
  local_transport: 'Local transport',
  stay: 'Stay',
  food: 'Food',
  snacks: 'Snacks and drinks',
  sightseeing: 'Sightseeing',
  adventure: 'Adventure',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  religious: 'Temple and prasad',
  fuel: 'Fuel',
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
  category: z.enum(CATEGORIES),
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
