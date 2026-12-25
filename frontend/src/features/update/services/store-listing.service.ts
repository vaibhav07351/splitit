import { ANDROID_PACKAGE } from '@/shared/config/env';
import { openExternalUrl } from '@/shared/utils/external-link';

export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/** Opens SplitOuting's Play Store page (the Play Store app when installed, else the browser). */
export function openPlayStoreListing(): Promise<void> {
  return openExternalUrl(PLAY_STORE_URL);
}
