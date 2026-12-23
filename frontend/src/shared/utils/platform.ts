import { Platform } from 'react-native';

import { getPublicWebOrigin } from '@/shared/config/env';

/** True in the web build (react-native-web), false on Android and iOS. */
export const isWeb = Platform.OS === 'web';

/**
 * Where links into the web app point: the configured public origin, else (web build) the
 * address this page is served from. '' on a phone when none is configured.
 */
export function webAppOrigin(): string {
  return getPublicWebOrigin() || (isWeb ? window.location.origin : '');
}
