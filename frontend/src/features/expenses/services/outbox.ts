/**
 * The outbox: changes made on this phone, waiting to reach the server, in the order they were
 * made. Pure rules only (what to queue, what an answer means, how long to wait); the sync
 * service does the I/O.
 *
 * An item's lifecycle:  queued -> (sent) -> done
 *                                       -> retry later (no network, server busy)
 *                                       -> parked (refused or conflict): Retry or Discard
 */
import { z } from 'zod';

import { ApiError, NetworkError } from '@/shared/api/client';

const expenseBody = z.object({
  kind: z.enum(['shared', 'personal']),
  title: z.string(),
  category: z.string(),
  amountPaise: z.number().int(),
  splitMethod: z.enum(['equal', 'exact', 'percent', 'shares']),
  spentAt: z.string(),
  note: z.string(),
  payers: z.array(z.object({ member: z.string(), amount: z.number().int() })),
  parts: z.array(z.object({ member: z.string(), weight: z.number().int().optional() })),
});

const settlementBody = z.object({
  fromMember: z.string(),
  toMember: z.string(),
  amountPaise: z.number().int(),
  paidAt: z.string(),
  note: z.string(),
});

export const outboxItemSchema = z.object({
  opId: z.string(),
  /** The account that made the change: another account signing in never sends it. */
  uid: z.string(),
  groupId: z.string(),
  entity: z.enum(['expense', 'settlement']),
  entityId: z.string(),
  action: z.enum(['put', 'delete']),
  expense: expenseBody.optional(),
  settlement: settlementBody.optional(),
  attempts: z.number().int(),
  /** Epoch ms before which this item is not retried. */
  notBefore: z.number(),
  parked: z
    .object({ reason: z.enum(['conflict', 'refused', 'gone']), message: z.string() })
    .optional(),
});

export type OutboxItem = z.infer<typeof outboxItemSchema>;

export const entityKey = (item: Pick<OutboxItem, 'entity' | 'entityId'>): string =>
  `${item.entity}:${item.entityId}`;

/**
 * Adds a change to the queue. A put while an earlier put for the same thing is still waiting
 * (not parked) replaces that one's content, so ten quick edits send once.
 */
export function enqueue(items: readonly OutboxItem[], next: OutboxItem): OutboxItem[] {
  const last = [...items].reverse().find((i) => entityKey(i) === entityKey(next));
  if (next.action === 'put' && last && last.action === 'put' && !last.parked) {
    return items.map((i) =>
      i.opId === last.opId ? { ...i, expense: next.expense, settlement: next.settlement } : i,
    );
  }
  return [...items, next];
}

/** True while this entity has any change waiting (queued or parked) on this phone. */
export function hasPending(items: readonly OutboxItem[], key: string): boolean {
  return items.some((i) => entityKey(i) === key);
}

/** What one server answer means for the item that was sent. */
export type Outcome =
  | { readonly kind: 'done' }
  | { readonly kind: 'conflict'; readonly serverCopy: unknown }
  | { readonly kind: 'park'; readonly reason: 'refused' | 'gone'; readonly message: string }
  | { readonly kind: 'retry'; readonly wait: 'network' | 'server' }
  | { readonly kind: 'signed-out' };

export function classify(error: unknown, action: OutboxItem['action']): Outcome {
  if (error instanceof NetworkError) {
    return { kind: 'retry', wait: 'network' };
  }
  if (!(error instanceof ApiError)) {
    return { kind: 'park', reason: 'refused', message: 'This change could not be read.' };
  }
  if (error.status === 401) {
    return { kind: 'signed-out' };
  }
  if (error.status === 409) {
    return { kind: 'conflict', serverCopy: error.body };
  }
  if (error.status === 404) {
    // Deleting something already gone is the result we wanted.
    return action === 'delete'
      ? { kind: 'done' }
      : { kind: 'park', reason: 'gone', message: 'This was deleted or you left the trip.' };
  }
  if (error.status === 408 || error.status === 429 || error.status >= 500) {
    return { kind: 'retry', wait: 'server' };
  }
  return { kind: 'park', reason: 'refused', message: error.message };
}

const BASE_DELAY_MS = 5_000;
const MAX_NETWORK_DELAY_MS = 60_000;
const MAX_SERVER_DELAY_MS = 5 * 60_000;

/** Back-off before the next try: 5 s doubling, capped at 1 min (offline) or 5 min (server). */
export function retryDelayMs(attempts: number, wait: 'network' | 'server'): number {
  const cap = wait === 'network' ? MAX_NETWORK_DELAY_MS : MAX_SERVER_DELAY_MS;
  return Math.min(cap, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
}
