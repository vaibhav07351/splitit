import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  catchUpTrips,
  loadTripsExpenses,
  subscribeTripChanges,
} from '@/features/expenses/services/expenses.service';
import type { Expense } from '@/features/expenses/types/expense';
import { useGroups } from '@/features/groups/hooks/use-groups';
import {
  readShowAmounts,
  saveShowAmounts,
} from '@/features/home/services/home-preferences.service';
import { tripsByYear, type TripsOverview } from '@/features/home/utils/trips-by-year';
import { useStoreReload, type StoreLoad } from '@/shared/hooks/use-store-reload';
import { logger } from '@/shared/logging/logger';

export interface TripsOverviewState {
  readonly overview: TripsOverview;
  readonly load: StoreLoad;
  readonly showAmounts: boolean;
  readonly toggleAmounts: () => void;
}

/**
 * The home dashboard: the trips list, each trip's saved expenses (trips that changed on the
 * server are pulled first), grouped by year, plus the saved "show amounts" choice.
 */
export function useTripsOverview(uid: string): TripsOverviewState {
  const { groups, load: listLoad } = useGroups(uid);
  const [expensesByTrip, setExpensesByTrip] = useState<Record<string, readonly Expense[]>>({});
  const idsKey = groups.map((g) => g.id).join(',');
  const reload = useCallback(async () => {
    setExpensesByTrip(
      await loadTripsExpenses(
        uid,
        groups.map((g) => g.id),
      ),
    );
  }, [uid, groups]);
  const tripsLoad = useStoreReload(subscribeTripChanges, reload, uid, idsKey);

  // Catch up only when the server's change numbers move, not on every local reload.
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const seqKey = groups.map((g) => `${g.id}:${g.lastSeq}`).join(',');
  useEffect(() => {
    if (seqKey) {
      catchUpTrips(uid, groupsRef.current).catch((error: unknown) => {
        logger.warn('use-trips-overview', 'Catching up trips failed', { error: String(error) });
      });
    }
  }, [uid, seqKey]);

  const [showAmounts, setShowAmounts] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void readShowAmounts().then((show) => {
      if (!cancelled) {
        setShowAmounts(show);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const toggleAmounts = useCallback(() => {
    const next = !showAmounts;
    setShowAmounts(next);
    void saveShowAmounts(next);
  }, [showAmounts]);

  const overview = useMemo(() => tripsByYear(groups, expensesByTrip), [groups, expensesByTrip]);
  const load: StoreLoad = listLoad.status !== 'ready' ? listLoad : tripsLoad;
  return { overview, load, showAmounts, toggleAmounts };
}
