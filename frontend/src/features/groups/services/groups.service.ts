import {
  cacheGroup,
  cacheGroups,
  fetchGroup,
  fetchGroups,
  fetchInvitePreview,
  patchGroup,
  postGroup,
  postInvite,
  postJoin,
  postMember,
  readCachedGroup,
  readCachedGroups,
} from '@/features/groups/repositories/groups.repository';
import {
  groupConflictSchema,
  type Group,
  type GroupDetail,
  type Invite,
  type InvitePreview,
  type ListedGroup,
  type Member,
  type NewGroupInput,
  type TripDetailsInput,
} from '@/features/groups/types/group';
import { ApiError, NetworkError } from '@/shared/api/client';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import { notifyStoreChanged, subscribeStore } from '@/shared/storage/store-events';
import { webAppOrigin } from '@/shared/utils/platform';

/** Max length of a trip name and a member name (same limits as the server). */
export const MAX_GROUP_NAME = 60;
export const MAX_MEMBER_NAME = 40;

/** Calls `listener` whenever local data changes; returns the unsubscribe function. */
export const subscribeLocalChanges = subscribeStore;

/** The local copy first (instant, offline); null when this phone has never loaded it. */
export function cachedGroups(uid: string): Promise<ListedGroup[] | null> {
  return readCachedGroups(uid);
}

export function cachedGroup(uid: string, groupId: string): Promise<GroupDetail | null> {
  return readCachedGroup(uid, groupId);
}

/**
 * Refreshes the group list from the server into the local copy. Offline is not an error
 * (the local copy stays); anything else is thrown for the screen to show.
 */
export async function refreshGroups(uid: string): Promise<void> {
  try {
    await cacheGroups(uid, await fetchGroups());
    notifyStoreChanged();
  } catch (error) {
    if (error instanceof NetworkError) {
      return;
    }
    throw error;
  }
}

/** Refreshes one group. A 404 means the person is no longer in it. */
export async function refreshGroup(uid: string, groupId: string): Promise<'ok' | 'gone'> {
  try {
    await cacheGroup(uid, await fetchGroup(groupId));
    notifyStoreChanged();
    return 'ok';
  } catch (error) {
    if (error instanceof NetworkError) {
      return 'ok';
    }
    if (error instanceof ApiError && error.status === 404) {
      return 'gone';
    }
    throw error;
  }
}

/** Creates a trip on the server (needs a connection) and caches it. */
export async function createGroup(uid: string, input: NewGroupInput): Promise<GroupDetail> {
  const detail = await postGroup(input);
  await cacheGroup(uid, detail);
  await refreshGroups(uid).catch((error: unknown) =>
    logger.warn('groups', 'List refresh after create failed', { error: String(error) }),
  );
  notifyStoreChanged();
  return detail;
}

export async function addFriend(uid: string, groupId: string, name: string): Promise<Member> {
  const member = await postMember(groupId, name);
  await refreshGroup(uid, groupId);
  return member;
}

/** A shareable invite link for the group: a web link when there is a web origin, else the app link. */
export async function createInviteLink(groupId: string): Promise<{ invite: Invite; url: string }> {
  const invite = await postInvite(groupId);
  const origin = webAppOrigin();
  const url = origin
    ? `${origin}/join/${encodeURIComponent(invite.token)}`
    : `splitit://join/${encodeURIComponent(invite.token)}`;
  return { invite, url };
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  try {
    return await fetchInvitePreview(token);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 410)) {
      throw new AppError('INVITE_GONE', 'This invite link has expired. Ask for a new one.');
    }
    throw error;
  }
}

/** Someone else saved the trip first; `current` is the trip as it is now. */
export class TripChangedError extends AppError {
  readonly current: Group;

  constructor(current: Group) {
    super('TRIP_CHANGED', 'Someone else changed this trip. Here is the latest.');
    this.current = current;
  }
}

/**
 * Saves a trip's name and dates (needs a connection, like starting a trip) and updates the
 * local copies. A stale version throws TripChangedError with the current trip.
 */
export async function updateGroup(
  uid: string,
  groupId: string,
  input: TripDetailsInput,
): Promise<Group> {
  let updated: Group;
  try {
    updated = await patchGroup(groupId, input);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const parsed = groupConflictSchema.safeParse(error.body);
      if (parsed.success) {
        await saveGroupLocally(uid, parsed.data.group);
        throw new TripChangedError(parsed.data.group);
      }
    }
    throw error;
  }
  await saveGroupLocally(uid, updated);
  return updated;
}

/** Puts a newer copy of the trip into the saved trip and list, keeping list-only fields. */
async function saveGroupLocally(uid: string, group: Group): Promise<void> {
  const [detail, list] = await Promise.all([readCachedGroup(uid, group.id), readCachedGroups(uid)]);
  await Promise.all([
    detail ? cacheGroup(uid, { ...detail, group }) : Promise.resolve(),
    list
      ? cacheGroups(
          uid,
          list.map((g) => (g.id === group.id ? { ...g, ...group } : g)),
        )
      : Promise.resolve(),
  ]);
  notifyStoreChanged();
}

/** Joins through an invite, optionally as one of the placeholder names ("this is me"). */
export async function joinGroup(
  uid: string,
  token: string,
  claimMemberId: string | null,
): Promise<GroupDetail> {
  const detail = await postJoin(token, claimMemberId ?? '');
  await cacheGroup(uid, detail);
  await refreshGroups(uid);
  return detail;
}

/** Members still in the group, in the order they joined. */
export function activeMembers(detail: GroupDetail): Member[] {
  return detail.members.filter((m) => m.removedAt === null);
}

/** Member id -> display name, "You" for the signed-in person (removed members included). */
export function memberNames(detail: GroupDetail): Record<string, string> {
  const names: Record<string, string> = {};
  for (const m of detail.members) {
    names[m.id] = m.id === detail.myMemberId ? 'You' : m.displayName;
  }
  return names;
}
