import { z } from 'zod';

import { apiRequest } from '@/shared/api/client';
import { clearTokens, saveTokens, type SessionTokens } from '@/shared/api/tokens';

const userSchema = z.object({
  id: z.string().min(1),
  email: z.string(),
  displayName: z.string(),
  photoUrl: z.string(),
});

/** The signed-in account as the server describes it. */
export type ApiUser = z.infer<typeof userSchema>;

const signInSchema = z.object({
  user: userSchema,
  tokens: z.object({
    accessToken: z.string().min(1),
    accessExpiresAt: z.string().min(1),
    refreshToken: z.string().min(1),
  }),
});

/** Exchange a Google id token for a SplitOuting session and remember its tokens. */
export async function signInWithGoogle(idToken: string): Promise<ApiUser> {
  const res = signInSchema.parse(
    await apiRequest<unknown>('/v1/auth/google', {
      method: 'POST',
      body: { idToken },
      auth: false,
    }),
  );
  const tokens: SessionTokens = { uid: res.user.id, ...res.tokens };
  await saveTokens(tokens);
  return res.user;
}

/** The signed-in user's profile (throws ApiError 401 when the session is gone). */
export async function fetchMe(): Promise<ApiUser> {
  return userSchema.parse(await apiRequest<unknown>('/v1/me'));
}

/** End the session on the server (best effort) and forget it on this phone either way. */
export async function signOutOfApi(): Promise<void> {
  try {
    await apiRequest<void>('/v1/auth/logout', { method: 'POST', timeoutMs: 8_000 });
  } finally {
    await clearTokens();
  }
}

/** Delete the account and its data on the server, then forget the session on this phone. */
export async function deleteAccountOnServer(): Promise<void> {
  await apiRequest<void>('/v1/account', { method: 'DELETE', timeoutMs: 60_000 });
  await clearTokens();
}
