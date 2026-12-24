import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  catchUpTrips,
  loadTrips,
  subscribeTripChanges,
} from '@/features/expenses/services/expenses.service';
import { useGroups } from '@/features/groups/hooks/use-groups';
import {
  activeMembers,
  cachedGroupDetails,
  memberNames,
  refreshGroup,
  saveMissingGroups,
} from '@/features/groups/services/groups.service';
import {
  readShowAmounts,
  saveShowAmounts,
} from '@/features/home/services/home-preferences.service';
import {
  tripsByYear,
  type TripPeople,
  type TripRecord,
  type TripsOverview,
} from '@/features/home/utils/trips-by-year';
import { useStoreReload, type StoreLoad } from '@/shared/hooks/use-store-reload';
import { logger } from '@/shared/logging/logger';

export interface TripsOverviewState {
  readonly overview: TripsOverview;
  readonly load: StoreLoad;
  readonly showAmounts: boolean;
  readonly toggleAmounts: () => void;
  /** The trip whose details are unfolded: the newest until the person picks. */
  readonly openId: string | null;
  readonly toggleTrip: (id: string) => void;
}

interface SavedTrips {
  readonly trips: Readonly<Record<string, TripRecord>>;
  readonly people: Readonly<Record<string, TripPeople>>;
}

async function readTrips(uid: string, ids: readonly string[]): Promise<SavedTrips> {
  const [trips, details] = await Promise.all([loadTrips(uid, ids), cachedGroupDetails(uid, ids)]);
  const people = Object.fromEntries(
    Object.entries(details).map(([id, d]) => [
      id,
      { names: memberNames(d), active: activeMembers(d).map((m) => m.id) },
    ]),
  );
  return { trips, people };
}

/**
 * The home timeline: the trips list with each trip's saved money and people (what this phone
 * is behind on is pulled in the background), by year, plus the saved "show amounts" choice.
 */
export function useTripsOverview(uid: string): TripsOverviewState {
  const { groups, load: listLoad } = useGroups(uid);
  const [saved, setSaved] = useState<SavedTrips>({ trips: {}, people: {} });
  const idsKey = groups.map((g) => g.id).join(',');
  const reload = useCallback(async () => {
    setSaved(
      await readTrips(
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

  useEffect(() => {
    if (idsKey) {
      saveMissingGroups(uid, idsKey.split(',')).catch((error: unknown) => {
        logger.warn('use-trips-overview', 'Loading trip members failed', { error: String(error) });
      });
    }
  }, [uid, idsKey]);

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

  const overview = useMemo(() => tripsByYear(groups, saved.trips, saved.people), [groups, saved]);

  // undefined until the person taps one; null once they fold it.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const openId = picked === undefined ? (overview.years[0]?.trips[0]?.id ?? null) : picked;
  const toggleTrip = useCallback((id: string) => setPicked(id === openId ? null : id), [openId]);
  // Friends may have joined since: the unfolded trip shows who is in it now.
  useEffect(() => {
    if (openId) {
      refreshGroup(uid, openId).catch((error: unknown) => {
        logger.warn('use-trips-overview', 'Refreshing a trip failed', { error: String(error) });
      });
    }
  }, [uid, openId]);

  const load: StoreLoad = listLoad.status !== 'ready' ? listLoad : tripsLoad;
  return { overview, load, showAmounts, toggleAmounts, openId, toggleTrip };
}
