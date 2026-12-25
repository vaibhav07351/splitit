import {
  conflictSchema,
  deleteExpense,
  deleteSettlement,
  fetchChanges,
  putExpense,
  putSettlement,
  readOutbox,
  readTrip,
  removeTrip,
  writeOutbox,
  writeTrip,
  type TripData,
} from '@/features/expenses/repositories/expenses.repository';
import {
  classify,
  enqueue,
  entityKey,
  hasPending,
  retryDelayMs,
  type OutboxItem,
} from '@/features/expenses/services/outbox';
import type {
  Expense,
  ExpenseInput,
  Settlement,
  SettlementInput,
} from '@/features/expenses/types/expense';
import { ApiError, NetworkError } from '@/shared/api/client';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import { split, SPLIT_ERROR_TEXT } from '@/shared/money/ledger';
import { notifyStoreChanged, subscribeStore } from '@/shared/storage/store-events';
import { createId } from '@/shared/utils/id';
import { forEachLimited } from '@/shared/utils/parallel';
import { serializeWrite } from '@/shared/utils/serialize-write';

/** Pages of changes pulled at most in one sync (500 each). */
const MAX_PULL_PAGES = 50;

/** One trip as the screens see it: live rows plus what is still waiting to sync. */
export interface TripView {
  readonly expenses: readonly Expense[];
  readonly settlements: readonly Settlement[];
  /** "expense:<id>" keys with a change on this phone not yet on the server. */
  readonly pendingKeys: ReadonlySet<string>;
  /** Changes the server refused or that clashed with someone else's edit. */
  readonly parked: readonly OutboxItem[];
}

/** Calls `listener` whenever local data changes; returns the unsubscribe function. */
export const subscribeTripChanges = subscribeStore;

export async function loadTrip(uid: string, groupId: string): Promise<TripView> {
  const [trip, outbox] = await Promise.all([readTrip(uid, groupId), readOutbox(uid)]);
  const mine = outbox.filter((i) => i.uid === uid && i.groupId === groupId);
  return {
    expenses: Object.values(trip.expenses)
      .filter((e) => !e.deleted)
      .sort((a, b) => b.spentAt.localeCompare(a.spentAt) || b.id.localeCompare(a.id)),
    settlements: Object.values(trip.settlements)
      .filter((s) => !s.deleted)
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
    pendingKeys: new Set(mine.filter((i) => !i.parked).map(entityKey)),
    parked: mine.filter((i) => i.parked),
  };
}

/** Saves an expense on this phone at once and queues it for the server. Returns its id. */
export async function saveExpense(
  uid: string,
  groupId: string,
  myMemberId: string,
  input: ExpenseInput,
  existingId?: string,
): Promise<string> {
  const id = existingId ?? createId('e');
  const payer = input.payers[0]?.member ?? myMemberId;
  const shares = split(input.amountPaise, input.splitMethod, input.parts, payer);
  if (!shares.ok) {
    throw new AppError('INVALID_SPLIT', SPLIT_ERROR_TEXT[shares.error]);
  }
  await mutateTrip(uid, groupId, (trip) => {
    const current = trip.expenses[id];
    trip.expenses[id] = {
      id,
      groupId,
      kind: input.kind,
      title: input.title,
      category: input.category,
      amountPaise: input.amountPaise,
      splitMethod: input.splitMethod,
      spentAt: input.spentAt,
      note: input.note,
      payers: input.payers.map((p) => ({ member: p.member, amount: p.amount, weight: 0 })),
      shares: [...shares.portions],
      createdByMember: current?.createdByMember ?? myMemberId,
      version: current?.version ?? 0,
      serverSeq: current?.serverSeq ?? 0,
      deleted: false,
    };
  });
  await queue(uid, {
    groupId,
    entity: 'expense',
    entityId: id,
    action: 'put',
    expense: { ...input, payers: [...input.payers], parts: [...input.parts] },
  });
  return id;
}

/** Removes an expense on this phone at once and queues the delete. */
export async function removeExpense(uid: string, groupId: string, id: string): Promise<void> {
  await mutateTrip(uid, groupId, (trip) => {
    const current = trip.expenses[id];
    if (current) {
      trip.expenses[id] = { ...current, deleted: true };
    }
  });
  await queue(uid, { groupId, entity: 'expense', entityId: id, action: 'delete' });
}

/** Records a payment between two members (outside the app) and queues it. */
export async function recordSettlement(
  uid: string,
  groupId: string,
  myMemberId: string,
  input: SettlementInput,
): Promise<string> {
  const id = createId('st');
  await mutateTrip(uid, groupId, (trip) => {
    trip.settlements[id] = {
      id,
      groupId,
      ...input,
      createdByMember: myMemberId,
      version: 0,
      serverSeq: 0,
      deleted: false,
    };
  });
  await queue(uid, {
    groupId,
    entity: 'settlement',
    entityId: id,
    action: 'put',
    settlement: input,
  });
  return id;
}

/** Puts a parked change back in the queue (after a conflict: my version goes on top). */
export async function retryParked(uid: string, opId: string): Promise<void> {
  await mutateOutbox(uid, (items) =>
    items.map((i) =>
      i.opId === opId ? { ...i, parked: undefined, attempts: 0, notBefore: 0 } : i,
    ),
  );
  void syncAll(uid);
}

/** Drops a parked change and reloads the server's copy for that group. */
export async function discardParked(uid: string, opId: string): Promise<void> {
  let groupId: string | null = null;
  await mutateOutbox(uid, (items) => {
    groupId = items.find((i) => i.opId === opId)?.groupId ?? null;
    return items.filter((i) => i.opId !== opId);
  });
  if (groupId) {
    await mutateTrip(uid, groupId, (trip) => {
      trip.cursor = 0; // pull everything again so the server copy replaces the local one
    });
    void syncGroup(uid, groupId);
  }
}

/** How many changes are still waiting to reach the server (for the sync banner). */
export async function pendingCount(uid: string): Promise<{ waiting: number; parked: number }> {
  const items = (await readOutbox(uid)).filter((i) => i.uid === uid);
  return {
    waiting: items.filter((i) => !i.parked).length,
    parked: items.filter((i) => i.parked).length,
  };
}

/**
 * Drops this phone's copy of a trip the person is no longer in, with its unsent changes: the
 * server would refuse them, and there is no trip left to decide about them in.
 */
export async function forgetTrip(uid: string, groupId: string): Promise<void> {
  let unsent = 0;
  await mutateOutbox(uid, (items) => {
    const kept = items.filter((i) => i.groupId !== groupId);
    unsent = items.length - kept.length;
    return kept;
  });
  if (unsent > 0) {
    logger.warn('expenses.sync', 'Dropped unsent changes of a trip that is gone', { unsent });
  }
  await serializeWrite(tripLock(uid, groupId), () => removeTrip(uid, groupId));
}

/** A trip's saved live rows. */
export type SavedTrip = Pick<TripView, 'expenses' | 'settlements'>;

/** Saved live rows of several trips, keyed by trip id (local copy, works offline). */
export async function loadTrips(
  uid: string,
  groupIds: readonly string[],
): Promise<Record<string, SavedTrip>> {
  const trips = await Promise.all(groupIds.map((id) => readTrip(uid, id)));
  return Object.fromEntries(
    groupIds.map((id, i) => [
      id,
      {
        expenses: Object.values(trips[i]?.expenses ?? {}).filter((e) => !e.deleted),
        settlements: Object.values(trips[i]?.settlements ?? {}).filter((s) => !s.deleted),
      },
    ]),
  );
}

/** Trips pulled at once when catching up from the trips list. */
const CATCH_UP_PARALLEL = 4;

/**
 * Pulls only the trips this phone is behind on: the trips list says the last change each
 * person's feed has (`lastSeq`), and a trip whose saved cursor is below it gets pulled.
 * Failures are logged by `pull`; the saved copy stays.
 */
export async function catchUpTrips(
  uid: string,
  trips: readonly { id: string; lastSeq: number }[],
): Promise<void> {
  const cursors = await Promise.all(trips.map((t) => readTrip(uid, t.id)));
  const behind = trips.filter((t, i) => t.lastSeq > (cursors[i]?.cursor ?? 0)).map((t) => t.id);
  await forEachLimited(behind, CATCH_UP_PARALLEL, (groupId) => pull(uid, groupId));
}

// Sync engine: send the outbox in order, then pull each group's changes.

const running = new Map<string, Promise<void>>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Sends waiting changes, then pulls this group's. Safe to call often (single-flight). */
export function syncGroup(uid: string, groupId: string): Promise<void> {
  return syncAll(uid).then(() => pull(uid, groupId));
}

/** Sends every waiting change of this account. Single-flight per account. */
export function syncAll(uid: string): Promise<void> {
  const inFlight = running.get(uid);
  if (inFlight) {
    return inFlight;
  }
  const run = push(uid)
    .catch((error: unknown) => {
      logger.error('expenses.sync', 'Sending changes failed', {
        shape: error instanceof Error ? error.name : 'unknown',
      });
    })
    .finally(() => running.delete(uid));
  running.set(uid, run);
  return run;
}

/** Stops the retry timer (sign-out). */
export function stopSync(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

async function push(uid: string): Promise<void> {
  for (;;) {
    const items = await readOutbox(uid);
    const next = items.find((i) => i.uid === uid && !i.parked);
    if (!next) {
      return;
    }
    const wait = next.notBefore - Date.now();
    if (wait > 0) {
      scheduleRetry(uid, wait);
      return;
    }
    const trip = await readTrip(uid, next.groupId);
    const base = trip.known[entityKey(next)] ?? 0;
    try {
      const saved = await send(next, base);
      await afterSaved(uid, next, saved);
    } catch (error) {
      const outcome = classify(error, next.action);
      if (outcome.kind === 'done') {
        await afterSaved(uid, next, null);
        continue;
      }
      if (outcome.kind === 'signed-out') {
        return; // the API client already told the person; nothing more is sent
      }
      if (outcome.kind === 'retry') {
        const attempts = next.attempts + 1;
        const delay = retryDelayMs(attempts, outcome.wait);
        await mutateOutbox(uid, (all) =>
          all.map((i) =>
            i.opId === next.opId ? { ...i, attempts, notBefore: Date.now() + delay } : i,
          ),
        );
        scheduleRetry(uid, delay);
        return;
      }
      if (outcome.kind === 'conflict') {
        await applyServerCopy(uid, next.groupId, outcome.serverCopy);
      }
      const parked =
        outcome.kind === 'conflict'
          ? {
              reason: 'conflict' as const,
              message: 'Someone changed this before your edit reached the server.',
            }
          : { reason: outcome.reason, message: outcome.message };
      await mutateOutbox(uid, (all) =>
        all.map((i) => (i.opId === next.opId ? { ...i, parked } : i)),
      );
      notifyStoreChanged();
    }
  }
}

function send(item: OutboxItem, base: number): Promise<Expense | Settlement> {
  if (item.entity === 'expense') {
    if (item.action === 'delete') {
      return deleteExpense(item.groupId, item.entityId, base);
    }
    if (!item.expense) {
      throw new AppError('BAD_OUTBOX', 'Queued expense has no content');
    }
    return putExpense(item.groupId, item.entityId, item.expense as ExpenseInput, base);
  }
  if (item.action === 'delete') {
    return deleteSettlement(item.groupId, item.entityId, base);
  }
  if (!item.settlement) {
    throw new AppError('BAD_OUTBOX', 'Queued payment has no content');
  }
  return putSettlement(item.groupId, item.entityId, item.settlement, base);
}

/** The server confirmed (or the thing was already gone): store its copy, drop the item. */
async function afterSaved(
  uid: string,
  item: OutboxItem,
  saved: Expense | Settlement | null,
): Promise<void> {
  await mutateOutbox(uid, (all) => all.filter((i) => i.opId !== item.opId));
  const stillPending = hasPending(await readOutbox(uid), entityKey(item));
  await mutateTrip(uid, item.groupId, (trip) => {
    const key = entityKey(item);
    if (!saved) {
      delete trip.known[key];
      return;
    }
    trip.known[key] = saved.version;
    if (stillPending) {
      return; // a newer local change is queued: keep showing it
    }
    if (item.entity === 'expense') {
      trip.expenses[item.entityId] = saved as Expense;
    } else {
      trip.settlements[item.entityId] = saved as Settlement;
    }
  });
}

async function applyServerCopy(uid: string, groupId: string, body: unknown): Promise<void> {
  const parsed = conflictSchema.safeParse(body);
  if (!parsed.success) {
    return;
  }
  await mutateTrip(uid, groupId, (trip) => {
    const { expense, settlement } = parsed.data;
    if (expense) {
      trip.expenses[expense.id] = expense;
      trip.known[`expense:${expense.id}`] = expense.version;
    }
    if (settlement) {
      trip.settlements[settlement.id] = settlement;
      trip.known[`settlement:${settlement.id}`] = settlement.version;
    }
  });
}

/** Pulls the group's changes. Rows with a change waiting on this phone keep the local copy. */
async function pull(uid: string, groupId: string): Promise<void> {
  try {
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      const trip = await readTrip(uid, groupId);
      const changes = await fetchChanges(groupId, trip.cursor);
      const outbox = await readOutbox(uid);
      await mutateTrip(uid, groupId, (t) => {
        for (const e of changes.expenses) {
          if (!hasPending(outbox, `expense:${e.id}`)) {
            t.expenses[e.id] = e;
            t.known[`expense:${e.id}`] = e.version;
          }
        }
        for (const s of changes.settlements) {
          if (!hasPending(outbox, `settlement:${s.id}`)) {
            t.settlements[s.id] = s;
            t.known[`settlement:${s.id}`] = s.version;
          }
        }
        t.cursor = changes.cursor;
      });
      if (!changes.hasMore) {
        return;
      }
    }
  } catch (error) {
    // Offline is normal: the next sync pulls. Anything else is worth a log line.
    if (!(error instanceof NetworkError)) {
      logger.warn('expenses.sync', 'Pulling changes failed', {
        shape: error instanceof Error ? error.name : 'unknown',
        status: error instanceof ApiError ? error.status : undefined,
      });
    }
  }
}

function scheduleRetry(uid: string, delayMs: number): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void syncAll(uid);
  }, delayMs);
}

async function queue(
  uid: string,
  change: Pick<OutboxItem, 'groupId' | 'entity' | 'entityId' | 'action' | 'expense' | 'settlement'>,
): Promise<void> {
  await mutateOutbox(uid, (items) =>
    enqueue(items, { ...change, opId: createId('op'), uid, attempts: 0, notBefore: 0 }),
  );
  notifyStoreChanged();
  void syncAll(uid);
}

const tripLock = (uid: string, groupId: string) => `trip:${uid}:${groupId}`;

/** Read-modify-write of one trip, one at a time per trip, so quick taps never lose a change. */
function mutateTrip(uid: string, groupId: string, change: (trip: TripData) => void): Promise<void> {
  return serializeWrite(tripLock(uid, groupId), async () => {
    // Trip data is plain JSON, so a JSON round trip is a full, engine-independent copy.
    const trip = JSON.parse(JSON.stringify(await readTrip(uid, groupId))) as TripData;
    change(trip);
    await writeTrip(uid, groupId, trip);
    notifyStoreChanged();
  });
}

function mutateOutbox(uid: string, change: (items: OutboxItem[]) => OutboxItem[]): Promise<void> {
  return serializeWrite(`outbox:${uid}`, async () => {
    await writeOutbox(uid, change(await readOutbox(uid)));
  });
}
