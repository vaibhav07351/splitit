import { useCallback, useEffect, useState } from 'react';

import {
  discardParked,
  loadTrip,
  pendingCount,
  removeExpense,
  recordSettlement,
  retryParked,
  saveExpense,
  subscribeTripChanges,
  syncGroup,
  type TripView,
} from '@/features/expenses/services/expenses.service';
import type { ExpenseInput, SettlementInput } from '@/features/expenses/types/expense';

export type { OutboxItem } from '@/features/expenses/services/outbox';
import { useStoreReload, type StoreLoad } from '@/shared/hooks/use-store-reload';

const EMPTY: TripView = { expenses: [], settlements: [], pendingKeys: new Set(), parked: [] };

/** One trip's expenses and payments, synced when the screen opens. */
export function useTrip(uid: string, groupId: string): { trip: TripView; load: StoreLoad } {
  const [trip, setTrip] = useState<TripView>(EMPTY);
  const reload = useCallback(async () => {
    setTrip(await loadTrip(uid, groupId));
  }, [uid, groupId]);
  const load = useStoreReload(subscribeTripChanges, reload, `${uid}:${groupId}`);

  useEffect(() => {
    void syncGroup(uid, groupId);
  }, [uid, groupId]);

  return { trip, load };
}

/** The write actions for a trip, bound to the signed-in person. */
export function useTripActions(uid: string, groupId: string, myMemberId: string) {
  return {
    saveExpense: (input: ExpenseInput, existingId?: string) =>
      saveExpense(uid, groupId, myMemberId, input, existingId),
    removeExpense: (expenseId: string) => removeExpense(uid, groupId, expenseId),
    recordSettlement: (input: SettlementInput) => recordSettlement(uid, groupId, myMemberId, input),
    retryParked: (opId: string) => retryParked(uid, opId),
    discardParked: (opId: string) => discardParked(uid, opId),
    syncNow: () => syncGroup(uid, groupId),
  };
}

/** How many changes are waiting to sync, for the banner. */
export function usePendingCount(uid: string | null): { waiting: number; parked: number } {
  const [counts, setCounts] = useState({ waiting: 0, parked: 0 });
  const reload = useCallback(async () => {
    setCounts(uid ? await pendingCount(uid) : { waiting: 0, parked: 0 });
  }, [uid]);
  useStoreReload(subscribeTripChanges, reload, uid);
  return counts;
}
