import { useMemo } from 'react';

import { useTrip, useTripActions } from '@/features/expenses/hooks/use-trip';
import type { TripView } from '@/features/expenses/services/expenses.service';
import { memberNames } from '@/features/groups/hooks/use-group-actions';
import { useGroup } from '@/features/groups/hooks/use-groups';
import type { GroupDetail } from '@/features/groups/types/group';
import { tripInsights, type TripInsights } from '@/features/report/utils/trip-insights';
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
  readonly insights: TripInsights | null;
  /** Member id -> name ("You" for the signed-in person). */
  readonly names: Readonly<Record<string, string>>;
  readonly load: StoreLoad;
  readonly actions: ReturnType<typeof useTripActions>;
}

/** The report from one person's side: your own, or a friend's worked out from the shared bills. */
export function usePersonReport(
  { detail, trip, report, insights }: TripScreenData,
  member: string,
): { report: TripReport | null; insights: TripInsights | null } {
  return useMemo(() => {
    if (!detail || member === detail.myMemberId) {
      return { report, insights };
    }
    const theirs = tripReport(trip.expenses, member, detail.group.covers);
    return {
      report: theirs,
      insights: tripInsights(trip.expenses, theirs, member, detail.group),
    };
  }, [detail, trip, report, insights, member]);
}

/** Everything the trip screen shows, worked out on the phone from the local copy. */
export function useTripReport(uid: string, groupId: string): TripScreenData {
  const group = useGroup(uid, groupId);
  const { trip, load: tripLoad } = useTrip(uid, groupId);
  const me = group.detail?.myMemberId ?? '';
  const actions = useTripActions(uid, groupId, me);

  const computed = useMemo(() => {
    if (!group.detail) {
      return { report: null, settle: null, insights: null, names: {} };
    }
    const { group: info, members, myMemberId } = group.detail;
    const ids = members.map((m) => m.id);
    const report = tripReport(trip.expenses, myMemberId, info.covers);
    return {
      report,
      settle: settleUp(ids, trip.expenses, trip.settlements, info.covers),
      insights: tripInsights(trip.expenses, report, myMemberId, info),
      names: memberNames(group.detail),
    };
  }, [group.detail, trip]);

  const load: StoreLoad = group.load.status !== 'ready' ? group.load : tripLoad;
  return { detail: group.detail, gone: group.gone, trip, load, actions, ...computed };
}
