import { z } from 'zod';

import { outboxItemSchema, type OutboxItem } from '@/features/expenses/services/outbox';
import {
  changesSchema,
  expenseSchema,
  settlementSchema,
  type Changes,
  type Expense,
  type ExpenseInput,
  type Settlement,
  type SettlementInput,
} from '@/features/expenses/types/expense';
import { apiRequest } from '@/shared/api/client';
import { readJson, removeKey, writeJson } from '@/shared/storage/json-store';

// Server calls. Each id is made on the phone, so PUT is safe to repeat.

export async function putExpense(
  groupId: string,
  id: string,
  input: ExpenseInput,
  baseVersion: number,
): Promise<Expense> {
  return expenseSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/expenses/${enc(id)}`, {
      method: 'PUT',
      body: { ...input, baseVersion },
    }),
  );
}

export async function deleteExpense(
  groupId: string,
  id: string,
  version: number,
): Promise<Expense> {
  return expenseSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/expenses/${enc(id)}`, {
      method: 'DELETE',
      query: { version },
    }),
  );
}

export async function putSettlement(
  groupId: string,
  id: string,
  input: SettlementInput,
  baseVersion: number,
): Promise<Settlement> {
  return settlementSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/settlements/${enc(id)}`, {
      method: 'PUT',
      body: { ...input, baseVersion },
    }),
  );
}

export async function deleteSettlement(
  groupId: string,
  id: string,
  version: number,
): Promise<Settlement> {
  return settlementSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/settlements/${enc(id)}`, {
      method: 'DELETE',
      query: { version },
    }),
  );
}

export async function fetchChanges(groupId: string, since: number): Promise<Changes> {
  return changesSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/changes`, {
      query: { since, limit: 500 },
    }),
  );
}

/** The server's copy sent with a 409, so the person can choose which version to keep. */
export const conflictSchema = z.object({
  code: z.literal('version_conflict'),
  expense: expenseSchema.optional(),
  settlement: settlementSchema.optional(),
});

// Local copy of one trip's expenses and payments, per signed-in account.

export const tripDataSchema = z.object({
  /** The change-feed cursor: everything up to here is in this copy. */
  cursor: z.number().int(),
  expenses: z.record(z.string(), expenseSchema),
  settlements: z.record(z.string(), settlementSchema),
  /** The last version the server confirmed, per "expense:<id>" / "settlement:<id>". */
  known: z.record(z.string(), z.number().int()),
});

export type TripData = z.infer<typeof tripDataSchema>;

export const EMPTY_TRIP: TripData = { cursor: 0, expenses: {}, settlements: {}, known: {} };

const tripKey = (uid: string, groupId: string) => `${uid}.trip.${groupId}`;
const outboxKey = (uid: string) => `${uid}.outbox`;

export async function readTrip(uid: string, groupId: string): Promise<TripData> {
  return (await readJson(tripKey(uid, groupId), tripDataSchema)) ?? EMPTY_TRIP;
}

export function writeTrip(uid: string, groupId: string, trip: TripData): Promise<void> {
  return writeJson(tripKey(uid, groupId), trip);
}

export function removeTrip(uid: string, groupId: string): Promise<void> {
  return removeKey(tripKey(uid, groupId));
}

export async function readOutbox(uid: string): Promise<OutboxItem[]> {
  return (await readJson(outboxKey(uid), z.array(outboxItemSchema))) ?? [];
}

export function writeOutbox(uid: string, items: readonly OutboxItem[]): Promise<void> {
  return writeJson(outboxKey(uid), items);
}

function enc(part: string): string {
  return encodeURIComponent(part);
}
