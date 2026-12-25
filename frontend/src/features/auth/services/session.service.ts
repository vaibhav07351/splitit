import { z } from 'zod';

import { signOutGoogleNative } from '@/features/auth/services/google-sign-in.service';
import {
  deleteAccountOnServer,
  fetchMe,
  signInWithGoogle,
  signOutOfApi,
  type ApiUser,
} from '@/shared/api/auth-api';
import { ApiError } from '@/shared/api/client';
import { getTokens, loadTokens } from '@/shared/api/tokens';
import { isCloudEnabled } from '@/shared/config/env';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import { stopSync } from '@/features/expenses/services/expenses.service';
import { removeAllWithPrefix } from '@/shared/storage/json-store';
import {
  clearSessionPreferences,
  PROFILE_KEY,
  readPreference,
  writePreference,
} from '@/shared/storage/preferences';

export type SessionUser = ApiUser;

/** Where the person is: still reading the saved session, signed out, or signed in. */
export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'signed-out' }
  | { readonly status: 'signed-in'; readonly user: SessionUser };

const profileSchema = z.object({
  id: z.string().min(1),
  email: z.string(),
  displayName: z.string(),
  photoUrl: z.string(),
});

async function readCachedProfile(uid: string): Promise<SessionUser | null> {
  const raw = await readPreference(PROFILE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = profileSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.id === uid ? parsed.data : null;
  } catch {
    return null; // an unreadable cache is just a cache miss
  }
}

/**
 * Opens the saved session. Offline (or a slow server) keeps the person signed in from the
 * cached profile; only a definite "session expired" (401) signs them out.
 */
export async function restoreSession(): Promise<SessionState> {
  const tokens = await loadTokens();
  if (!tokens) {
    return { status: 'signed-out' };
  }
  const cached = await readCachedProfile(tokens.uid);
  try {
    const user = await fetchMe();
    await writePreference(PROFILE_KEY, JSON.stringify(user));
    return { status: 'signed-in', user };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await signOut();
      return { status: 'signed-out' };
    }
    logger.warn('session', 'Profile refresh failed; using the cached profile', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return cached ? { status: 'signed-in', user: cached } : { status: 'signed-out' };
  }
}

/** Exchanges a Google ID token for a SplitOuting session. */
export async function signIn(idToken: string): Promise<SessionUser> {
  if (!isCloudEnabled()) {
    throw new AppError('AUTH_UNAVAILABLE', "This build isn't connected to a SplitOuting server.");
  }
  const user = await signInWithGoogle(idToken);
  await writePreference(PROFILE_KEY, JSON.stringify(user));
  return user;
}

/** Forgets everything this account left on the phone (trips, waiting changes, profile). */
async function forgetLocalData(uid: string | undefined): Promise<void> {
  stopSync();
  if (uid) {
    await removeAllWithPrefix(`${uid}.`);
  }
  await clearSessionPreferences();
}

/** Signs out on the server (best effort), of Google, and forgets this person's local data. */
export async function signOut(): Promise<void> {
  const uid = getTokens()?.uid;
  try {
    await signOutOfApi();
  } catch (error) {
    logger.warn('session', 'Server sign-out failed; local session cleared anyway', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
  }
  await signOutGoogleNative();
  await forgetLocalData(uid);
}

/** Deletes the account on the server, then everything about it on this phone. */
export async function deleteAccount(): Promise<void> {
  const uid = getTokens()?.uid;
  await deleteAccountOnServer();
  await signOutGoogleNative();
  await forgetLocalData(uid);
}
