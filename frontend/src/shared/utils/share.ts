import { Share } from 'react-native';

import { AppError } from '@/shared/errors/app-error';
import { isWeb } from '@/shared/utils/platform';

export type ShareOutcome = 'shared' | 'copied' | 'dismissed';

/**
 * Opens the share sheet with `message`. Browsers without one (most desktops), or that refuse
 * it, get the text copied to the clipboard instead, so the caller can say "copied".
 */
export async function shareText(message: string): Promise<ShareOutcome> {
  if (!isWeb) {
    const result = await Share.share({ message });
    return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: message });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'dismissed'; // the person closed the share sheet
      }
      // Any other refusal (e.g. NotAllowedError): fall back to copying.
    }
  }
  if (typeof navigator.clipboard?.writeText !== 'function') {
    throw new AppError('SHARE_FAILED', "This browser can't share or copy links.");
  }
  await navigator.clipboard.writeText(message);
  return 'copied';
}
