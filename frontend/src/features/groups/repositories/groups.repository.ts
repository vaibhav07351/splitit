import { z } from 'zod';

import {
  groupDetailSchema,
  groupSchema,
  groupPageSchema,
  inviteSchema,
  invitePreviewSchema,
  listedGroupSchema,
  memberSchema,
  type CoversInput,
  type Group,
  type GroupDetail,
  type Invite,
  type InvitePreview,
  type ListedGroup,
  type Member,
  type NewGroupInput,
  type TripDetailsInput,
} from '@/features/groups/types/group';
import { apiRequest } from '@/shared/api/client';
import { readJson, removeKey, writeJson } from '@/shared/storage/json-store';

/** Pages fetched at most when listing groups (200 each): far beyond a real person's trips. */
const MAX_LIST_PAGES = 10;

export async function fetchGroups(): Promise<ListedGroup[]> {
  const all: ListedGroup[] = [];
  let cursor = '';
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const res = groupPageSchema.parse(
      await apiRequest<unknown>('/v1/groups', { query: { cursor, limit: 200 } }),
    );
    all.push(...res.items);
    if (!res.nextCursor) {
      break;
    }
    cursor = res.nextCursor;
  }
  return all;
}

export async function fetchGroup(groupId: string): Promise<GroupDetail> {
  return groupDetailSchema.parse(await apiRequest<unknown>(`/v1/groups/${enc(groupId)}`));
}

export async function postGroup(input: NewGroupInput): Promise<GroupDetail> {
  return groupDetailSchema.parse(
    await apiRequest<unknown>('/v1/groups', { method: 'POST', body: input }),
  );
}

export async function postMember(groupId: string, displayName: string): Promise<Member> {
  return memberSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/members`, {
      method: 'POST',
      body: { displayName },
    }),
  );
}

export async function postInvite(groupId: string): Promise<Invite> {
  return inviteSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/invites`, { method: 'POST' }),
  );
}

export function deleteGroup(groupId: string): Promise<void> {
  return apiRequest<void>(`/v1/groups/${enc(groupId)}`, { method: 'DELETE' });
}

export function deleteMember(groupId: string, memberId: string): Promise<void> {
  return apiRequest<void>(`/v1/groups/${enc(groupId)}/members/${enc(memberId)}`, {
    method: 'DELETE',
  });
}

export function deleteInvites(groupId: string): Promise<void> {
  return apiRequest<void>(`/v1/groups/${enc(groupId)}/invites`, { method: 'DELETE' });
}

export async function fetchInvitePreview(token: string): Promise<InvitePreview> {
  return invitePreviewSchema.parse(await apiRequest<unknown>(`/v1/invites/${enc(token)}`));
}

export async function postJoin(token: string, claimMemberId: string): Promise<GroupDetail> {
  return groupDetailSchema.parse(
    await apiRequest<unknown>(`/v1/invites/${enc(token)}/join`, {
      method: 'POST',
      body: { claimMemberId },
    }),
  );
}

export async function patchGroup(groupId: string, input: TripDetailsInput): Promise<Group> {
  return groupSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}`, { method: 'PATCH', body: input }),
  );
}

export async function patchCovers(groupId: string, input: CoversInput): Promise<Group> {
  return groupSchema.parse(
    await apiRequest<unknown>(`/v1/groups/${enc(groupId)}/covers`, {
      method: 'PATCH',
      body: input,
    }),
  );
}

// Local copies, per signed-in account, so the app opens offline.
const listKey = (uid: string) => `${uid}.groups`;
const detailKey = (uid: string, groupId: string) => `${uid}.group.${groupId}`;

export function readCachedGroups(uid: string): Promise<ListedGroup[] | null> {
  return readJson(listKey(uid), z.array(listedGroupSchema));
}

export function cacheGroups(uid: string, groups: readonly ListedGroup[]): Promise<void> {
  return writeJson(listKey(uid), groups);
}

export function readCachedGroup(uid: string, groupId: string): Promise<GroupDetail | null> {
  return readJson(detailKey(uid, groupId), groupDetailSchema);
}

export function cacheGroup(uid: string, detail: GroupDetail): Promise<void> {
  return writeJson(detailKey(uid, detail.group.id), detail);
}

export function uncacheGroup(uid: string, groupId: string): Promise<void> {
  return removeKey(detailKey(uid, groupId));
}

function enc(part: string): string {
  return encodeURIComponent(part);
}
