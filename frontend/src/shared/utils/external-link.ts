import { Linking } from 'react-native';

import { AppError } from '@/shared/errors/app-error';

/** Opens a URL in the app that handles it (store, browser, UPI app); throws when none can. */
export async function openExternalUrl(url: string): Promise<void> {
  const supported = await Linking.canOpenURL(url);
  if (!supported) {
    throw new AppError('LINK_FAILED', 'No app on this phone can open that link');
  }
  await Linking.openURL(url);
}
