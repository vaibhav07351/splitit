import { z } from 'zod';

export const groupSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  currency: z.string(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** One trip (or flat, or outing). */
export type Group = z.infer<typeof groupSchema>;

export const memberSchema = z.object({
  id: z.string().min(1),
  groupId: z.string().min(1),
  displayName: z.string(),
  /** True once a signed-in person holds this member; false for a name-only placeholder. */
  joined: z.boolean(),
  joinedAt: z.string(),
  removedAt: z.string().nullable(),
});

export type Member = z.infer<typeof memberSchema>;

export const groupDetailSchema = z.object({
  group: groupSchema,
  members: z.array(memberSchema),
  myMemberId: z.string().min(1),
});

/** A group with its members and which member the signed-in person is. */
export type GroupDetail = z.infer<typeof groupDetailSchema>;

/**
 * A trip in the person's list: plus their member id in it and the last change their feed
 * shows, so only trips that changed are re-fetched. Defaults keep an older saved list readable.
 */
export const listedGroupSchema = groupSchema.extend({
  myMemberId: z.string().default(''),
  lastSeq: z.number().int().default(0),
});

export type ListedGroup = z.infer<typeof listedGroupSchema>;

export const groupPageSchema = z.object({
  items: z.array(listedGroupSchema),
  nextCursor: z.string(),
});

export const inviteSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string(),
});

export type Invite = z.infer<typeof inviteSchema>;

export const invitePreviewSchema = z.object({
  groupName: z.string(),
  memberCount: z.number().int(),
  placeholders: z.array(memberSchema),
});

/** What someone sees before joining through an invite link. */
export type InvitePreview = z.infer<typeof invitePreviewSchema>;

/** A trip's name and dates, as edited; `version` is the one the form was loaded from. */
export interface TripDetailsInput {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
  version: number;
}

/** The 409 answer to a stale trip edit: the trip as it is now. */
export const groupConflictSchema = z.object({ group: groupSchema });

export interface NewGroupInput {
  readonly name: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  /** Friends added by name; each becomes a placeholder they can claim when they join. */
  readonly members: readonly string[];
}
