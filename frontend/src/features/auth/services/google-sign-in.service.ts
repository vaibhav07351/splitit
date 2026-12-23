import Constants, { ExecutionEnvironment } from 'expo-constants';

import { getGoogleWebClientId } from '@/shared/config/env';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import { isWeb } from '@/shared/utils/platform';

type NativeGoogle = typeof import('@react-native-google-signin/google-signin');

let configuredWebClientId: string | null = null;

function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

async function loadNativeGoogle(): Promise<NativeGoogle> {
  try {
    return await import('@react-native-google-signin/google-signin');
  } catch (error) {
    logger.error('google-sign-in', 'Native Google module missing', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    throw new AppError(
      'AUTH_UNAVAILABLE',
      'This app version cannot use Google sign-in. Install the latest build from the Play Store.',
    );
  }
}

/** The native SDK must be configured with the WEB OAuth client id (not the Android one). */
function ensureConfigured(GoogleSignin: NativeGoogle['GoogleSignin']): void {
  const webClientId = getGoogleWebClientId();
  if (!webClientId) {
    throw new AppError('AUTH_UNAVAILABLE', 'Google sign-in is not set up in this build.');
  }
  if (configuredWebClientId !== webClientId) {
    GoogleSignin.configure({ webClientId, offlineAccess: false });
    configuredWebClientId = webClientId;
  }
}

function nativeErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return undefined;
  }
  const code = (error as { code: unknown }).code;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : undefined;
}

/**
 * Opens the system Google account picker (Android/iOS builds) and returns the ID token, or
 * null when the person cancels. Browser OAuth with a custom scheme is rejected by Google, so
 * phones always use the native SDK; the web build uses its own hook.
 */
export async function promptNativeGoogleIdToken(): Promise<string | null> {
  if (isWeb) {
    throw new AppError('AUTH_UNAVAILABLE', 'Use the web Google sign-in in the browser.');
  }
  if (isExpoGo()) {
    throw new AppError(
      'AUTH_UNAVAILABLE',
      'Google sign-in needs a development or store build; Expo Go cannot complete it.',
    );
  }
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } =
    await loadNativeGoogle();
  ensureConfigured(GoogleSignin);
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      return null;
    }
    if (!isSuccessResponse(response)) {
      throw new AppError('AUTH_FAILED', 'Google sign-in failed. Please try again.');
    }
    const idToken = response.data.idToken ?? (await GoogleSignin.getTokens()).idToken;
    if (!idToken) {
      throw new AppError('AUTH_FAILED', 'Google did not return an ID token.');
    }
    return idToken;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) {
      return null;
    }
    if (isErrorWithCode(error) && error.code === statusCodes.IN_PROGRESS) {
      throw new AppError('AUTH_IN_PROGRESS', 'Google sign-in is already open.');
    }
    if (isErrorWithCode(error) && error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new AppError('AUTH_UNAVAILABLE', 'Google Play Services is missing or out of date.');
    }
    const code = nativeErrorCode(error);
    logger.error('google-sign-in', 'Native Google sign-in failed', {
      shape: error instanceof Error ? error.name : 'unknown',
      code,
    });
    if (code === '10' || code === 'DEVELOPER_ERROR') {
      throw new AppError(
        'AUTH_MISCONFIGURED',
        "Google doesn't recognise this build yet (error 10). Its signing SHA-1 must be added to the Google Cloud Android client.",
      );
    }
    throw new AppError('AUTH_FAILED', 'Google sign-in failed. Please try again.');
  }
}

/** Signs out of the Google SDK too, so the next sign-in shows the account picker again. */
export async function signOutGoogleNative(): Promise<void> {
  if (isWeb || isExpoGo()) {
    return;
  }
  try {
    const { GoogleSignin } = await loadNativeGoogle();
    ensureConfigured(GoogleSignin);
    await GoogleSignin.signOut();
  } catch (error) {
    logger.warn('google-sign-in', 'Native Google sign-out failed', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
  }
}

/** Pulls the ID token out of an expo-auth-session result (web). */
export function extractGoogleIdToken(
  result: {
    type: string;
    authentication?: { idToken?: string | null } | null;
    params?: Record<string, string>;
  } | null,
): string | null {
  if (!result || result.type !== 'success') {
    return null;
  }
  const fromParams = result.params?.id_token;
  if (typeof fromParams === 'string' && fromParams.length > 0) {
    return fromParams;
  }
  const fromAuth = result.authentication?.idToken;
  return typeof fromAuth === 'string' && fromAuth.length > 0 ? fromAuth : null;
}
