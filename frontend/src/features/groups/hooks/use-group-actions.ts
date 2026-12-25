import { useMemo } from 'react';

import {
  activeMembers,
  addFriend,
  createGroup,
  createInviteLink,
  deleteTrip,
  joinGroup,
  leaveTrip,
  MAX_GROUP_NAME,
  MAX_MEMBER_NAME,
  memberNames,
  previewInvite,
  removeFriend,
  TripChangedError,
  turnOffInviteLinks,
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
      removeFriend: (groupId: string, memberId: string) => removeFriend(uid, groupId, memberId),
      leaveTrip: (groupId: string, myMemberId: string) => leaveTrip(uid, groupId, myMemberId),
      deleteTrip: (groupId: string) => deleteTrip(uid, groupId),
      createInviteLink: (groupId: string) => createInviteLink(groupId),
      turnOffInviteLinks: (groupId: string) => turnOffInviteLinks(groupId),
      previewInvite: (token: string) => previewInvite(token),
      joinGroup: (token: string, claimMemberId: string | null) =>
        joinGroup(uid, token, claimMemberId),
    }),
    [uid],
  );
}
