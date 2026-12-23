import { useCallback, useEffect, useState } from 'react';

import {
  cachedGroup,
  cachedGroups,
  refreshGroup,
  refreshGroups,
  subscribeLocalChanges,
} from '@/features/groups/services/groups.service';
import type { GroupDetail, ListedGroup } from '@/features/groups/types/group';
import { toUserMessage } from '@/shared/errors/app-error';
import { useStoreReload, type StoreLoad } from '@/shared/hooks/use-store-reload';
import { logger } from '@/shared/logging/logger';
import { notify } from '@/shared/ui/notify';

/** The person's trips: the local copy at once, refreshed from the server in the background. */
export function useGroups(uid: string): { groups: readonly ListedGroup[]; load: StoreLoad } {
  const [groups, setGroups] = useState<readonly ListedGroup[]>([]);
  const reload = useCallback(async () => {
    setGroups((await cachedGroups(uid)) ?? []);
  }, [uid]);
  const load = useStoreReload(subscribeLocalChanges, reload, uid);

  useEffect(() => {
    refreshGroups(uid).catch((error: unknown) => {
      logger.warn('use-groups', 'Refreshing trips failed', { error: String(error) });
      notify.error("Couldn't refresh your trips", toUserMessage(error));
    });
  }, [uid]);

  return { groups, load };
}

/**
 * One trip with its members. `gone` turns true when the server says the person is no longer
 * in it (or it was deleted).
 */
export function useGroup(
  uid: string,
  groupId: string,
): { detail: GroupDetail | null; gone: boolean; load: StoreLoad } {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [gone, setGone] = useState(false);
  const reload = useCallback(async () => {
    setDetail(await cachedGroup(uid, groupId));
  }, [uid, groupId]);
  const load = useStoreReload(subscribeLocalChanges, reload, `${uid}:${groupId}`);

  useEffect(() => {
    refreshGroup(uid, groupId)
      .then((result) => setGone(result === 'gone'))
      .catch((error: unknown) => {
        logger.warn('use-group', 'Refreshing the trip failed', { error: String(error) });
      });
  }, [uid, groupId]);

  return { detail, gone, load };
}
