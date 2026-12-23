import { useMemo } from 'react';

import { useTrip, useTripActions } from '@/features/expenses/hooks/use-trip';
import type { TripView } from '@/features/expenses/services/expenses.service';
import { memberNames } from '@/features/groups/hooks/use-group-actions';
import { useGroup } from '@/features/groups/hooks/use-groups';
import type { GroupDetail } from '@/features/groups/types/group';
import {
  settleUp,
  tripReport,
  type SettleUp,
  type TripReport,
} from '@/features/report/utils/trip-report';
import type { StoreLoad } from '@/shared/hooks/use-store-reload';

export interface TripScreenData {
  readonly detail: GroupDetail | null;
  readonly gone: boolean;
  readonly trip: TripView;
  readonly report: TripReport | null;
  readonly settle: SettleUp | null;
  /** Member id -> name ("You" for the signed-in person). */
  readonly names: Readonly<Record<string, string>>;
  readonly load: StoreLoad;
  readonly actions: ReturnType<typeof useTripActions>;
}

/** Everything the trip screen shows, worked out on the phone from the local copy. */
export function useTripReport(uid: string, groupId: string): TripScreenData {
  const group = useGroup(uid, groupId);
  const { trip, load: tripLoad } = useTrip(uid, groupId);
  const me = group.detail?.myMemberId ?? '';
  const actions = useTripActions(uid, groupId, me);

  const computed = useMemo(() => {
    if (!group.detail) {
      return { report: null, settle: null, names: {} };
    }
    const ids = group.detail.members.map((m) => m.id);
    return {
      report: tripReport(trip.expenses, group.detail.myMemberId),
      settle: settleUp(ids, trip.expenses, trip.settlements),
      names: memberNames(group.detail),
    };
  }, [group.detail, trip]);

  const load: StoreLoad = group.load.status !== 'ready' ? group.load : tripLoad;
  return { detail: group.detail, gone: group.gone, trip, load, actions, ...computed };
}
