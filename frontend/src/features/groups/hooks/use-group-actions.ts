import { useMemo } from 'react';

import {
  activeMembers,
  addFriend,
  createGroup,
  createInviteLink,
  joinGroup,
  MAX_GROUP_NAME,
  MAX_MEMBER_NAME,
  memberNames,
  previewInvite,
  TripChangedError,
  updateCovers,
  updateGroup,
} from '@/features/groups/services/groups.service';
import type { CoversInput, NewGroupInput, TripDetailsInput } from '@/features/groups/types/group';

export { activeMembers, MAX_GROUP_NAME, MAX_MEMBER_NAME, memberNames, TripChangedError };

/** Group actions bound to the signed-in person. Each needs a connection. */
export function useGroupActions(uid: string) {
  return useMemo(
    () => ({
      createGroup: (input: NewGroupInput) => createGroup(uid, input),
      updateGroup: (groupId: string, input: TripDetailsInput) => updateGroup(uid, groupId, input),
      updateCovers: (groupId: string, input: CoversInput) => updateCovers(uid, groupId, input),
      addFriend: (groupId: string, name: string) => addFriend(uid, groupId, name),
      createInviteLink: (groupId: string) => createInviteLink(groupId),
      previewInvite: (token: string) => previewInvite(token),
      joinGroup: (token: string, claimMemberId: string | null) =>
        joinGroup(uid, token, claimMemberId),
    }),
    [uid],
  );
}
