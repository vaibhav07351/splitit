import Constants from 'expo-constants';

function env(key: string): string {
  const extra = Constants.expoConfig?.extra as Record<string, string | undefined> | undefined;
  return (process.env[key] ?? extra?.[key] ?? '').trim();
}

/** Base URL of the SplitOuting API, without a trailing slash ('' when not configured). */
export function getApiBaseUrl(): string {
  return env('EXPO_PUBLIC_API_URL').replace(/\/+$/, '');
}

/**
 * True when the app talks to the SplitOuting API. False keeps every user local-only, either on
 * purpose (EXPO_PUBLIC_USE_LOCAL_DATA=true) or because no API address is configured.
 */
export function isCloudEnabled(): boolean {
  return env('EXPO_PUBLIC_USE_LOCAL_DATA') !== 'true' && getApiBaseUrl().length > 0;
}

/** The privacy policy page, served by the API's own address. */
export function getPrivacyPolicyUrl(): string {
  return `${getApiBaseUrl()}/privacy`;
}

/** Sentry project DSN for crash and error reports ('' turns reporting off). */
export function getSentryDsn(): string {
  return env('EXPO_PUBLIC_SENTRY_DSN');
}

export function getGoogleWebClientId(): string {
  return env('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
}

/**
 * Stable public web address of the app, used for the web Google redirect ('' when not
 * configured).
 */
export function getPublicWebOrigin(): string {
  return env('EXPO_PUBLIC_WEB_ORIGIN').replace(/\/+$/, '');
}

/** Android application id, used for the Play Store listing link. */
export const ANDROID_PACKAGE = 'com.vaibhav07351.splitouting';
