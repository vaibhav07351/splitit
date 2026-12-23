import { makeRedirectUri } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';

import type { GoogleSignInApi } from '@/features/auth/hooks/use-google-sign-in';
import { extractGoogleIdToken } from '@/features/auth/services/google-sign-in.service';
import { getGoogleWebClientId } from '@/shared/config/env';
import { AppError } from '@/shared/errors/app-error';
import { webAppOrigin } from '@/shared/utils/platform';

// Google sends the popup back to this app's own address. When the app loads inside that popup,
// this hands the result to the window that opened it and closes the popup. Without it the
// popup stays open showing the app and sign-in never finishes.
WebBrowser.maybeCompleteAuthSession();

/**
 * The OAuth redirect: localhost in development, else the stable public web origin
 * (EXPO_PUBLIC_WEB_ORIGIN). Register both in the Google Cloud web OAuth client.
 */
function webRedirectUri(): string {
  const host = typeof window === 'undefined' ? 'localhost' : window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return makeRedirectUri({ preferLocalhost: true });
  }
  return webAppOrigin();
}

/** Web only: browser OAuth that returns an ID token. */
export function useGoogleSignIn(): GoogleSignInApi {
  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: getGoogleWebClientId() || 'not-configured.apps.googleusercontent.com',
    redirectUri: webRedirectUri(),
    scopes: ['openid', 'profile', 'email'],
  });

  const promptIdToken = useCallback(async (): Promise<string | null> => {
    if (!getGoogleWebClientId()) {
      throw new AppError('AUTH_UNAVAILABLE', 'Google sign-in is not set up in this build.');
    }
    if (!request) {
      throw new AppError('AUTH_UNAVAILABLE', 'Sign-in is still loading. Try again in a moment.');
    }
    const result = await promptAsync();
    if (!result || result.type === 'dismiss' || result.type === 'cancel') {
      return null;
    }
    const idToken = extractGoogleIdToken(result);
    if (!idToken) {
      throw new AppError('AUTH_FAILED', 'Google sign-in failed. Please try again.');
    }
    return idToken;
  }, [request, promptAsync]);

  return { ready: request != null, promptIdToken };
}
