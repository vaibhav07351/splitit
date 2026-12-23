import { useCallback } from 'react';

import { promptNativeGoogleIdToken } from '@/features/auth/services/google-sign-in.service';

export interface GoogleSignInApi {
  ready: boolean;
  /** The Google ID token, or null when the person cancelled. */
  promptIdToken: () => Promise<string | null>;
}

/** Android/iOS builds: the system Google account picker. (Web: use-google-sign-in.web.ts.) */
export function useGoogleSignIn(): GoogleSignInApi {
  const promptIdToken = useCallback(() => promptNativeGoogleIdToken(), []);
  return { ready: true, promptIdToken };
}
