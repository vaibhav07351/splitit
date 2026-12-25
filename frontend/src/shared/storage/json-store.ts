import AsyncStorage from '@react-native-async-storage/async-storage';
import type { z } from 'zod';

import { logger } from '@/shared/logging/logger';

/**
 * Local copies of synced data, one AsyncStorage key per collection (Android cannot read one
 * value much over ~2 MB, so data is never kept under a single key). Every read is validated:
 * a value that no longer matches its schema reads as missing instead of crashing a screen.
 */
const PREFIX = 'splitouting.data.';

/** Reads and validates a value; null when missing or unreadable. */
export async function readJson<T>(key: string, schema: z.ZodType<T>): Promise<T | null> {
  const raw = await AsyncStorage.getItem(PREFIX + key);
  if (raw === null) {
    return null;
  }
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
    logger.warn('json-store', 'Stored value no longer matches its shape; ignoring it', { key });
  } catch {
    logger.warn('json-store', 'Stored value is not valid JSON; ignoring it', { key });
  }
  return null;
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(PREFIX + key);
}

/** Removes every stored value whose key starts with `keyPrefix` (e.g. one account's data). */
export async function removeAllWithPrefix(keyPrefix: string): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  const mine = keys.filter((k) => k.startsWith(PREFIX + keyPrefix));
  if (mine.length > 0) {
    await AsyncStorage.multiRemove(mine);
  }
}
