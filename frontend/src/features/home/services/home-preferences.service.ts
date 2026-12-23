import { readPreference, writePreference } from '@/shared/storage/preferences';

/** Whether home shows money. Saved on this phone only; off (memories first) by default. */
const SHOW_AMOUNTS_KEY = 'homeShowAmounts';

export async function readShowAmounts(): Promise<boolean> {
  return (await readPreference(SHOW_AMOUNTS_KEY)) === '1';
}

export function saveShowAmounts(show: boolean): Promise<void> {
  return writePreference(SHOW_AMOUNTS_KEY, show ? '1' : null);
}
