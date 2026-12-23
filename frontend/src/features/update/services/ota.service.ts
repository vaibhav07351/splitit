import * as Updates from 'expo-updates';
import { logger } from '@/shared/logging/logger';
import { isWeb } from '@/shared/utils/platform';

/**
 * Patch updates (EAS Update): JavaScript fixes that reach installed apps without a store
 * release. The app already downloads them in the background on launch; this service lets the
 * app check again on demand, restart into a downloaded patch, and label the running code.
 */

/** Result of asking the update server for a newer patch. */
export type PatchCheck = 'downloaded' | 'none' | 'unsupported';

const CHECK_TIMEOUT_MS = 20_000;

/** Patches only exist in store/preview builds; never on web, in Expo Go or in development. */
export function patchesSupported(): boolean {
  return !isWeb && Updates.isEnabled && !__DEV__;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Patch check timed out after ${ms} ms`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Check for a newer patch and download it. Throws when the server cannot be reached, so the
 * caller can tell "up to date" apart from "could not check".
 */
export async function checkAndDownloadPatch(): Promise<PatchCheck> {
  if (!patchesSupported()) {
    return 'unsupported';
  }
  const work = (async (): Promise<PatchCheck> => {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return 'none';
    }
    const fetched = await Updates.fetchUpdateAsync();
    return fetched.isNew || fetched.isRollBackToEmbedded ? 'downloaded' : 'none';
  })();
  try {
    return await withTimeout(work, CHECK_TIMEOUT_MS);
  } catch (error) {
    logger.warn('ota.service', 'Patch check failed', { error: String(error) });
    throw error;
  }
}

/** Restart into the downloaded patch. */
export async function restartIntoPatch(): Promise<void> {
  try {
    await Updates.reloadAsync();
  } catch (error) {
    logger.error('ota.service', 'Restart into patch failed', { error: String(error) });
    throw error;
  }
}

/** When the running code was made: the patch time, or the store build's time. */
export function runningCodeCreatedAt(): Date | null {
  return Updates.createdAt;
}

/** Short label for Settings: "patch 1a2b3c4d", or "" for the code that came with the build. */
export function runningPatchLabel(): string {
  if (!patchesSupported() || Updates.isEmbeddedLaunch || !Updates.updateId) {
    return '';
  }
  return `patch ${Updates.updateId.slice(0, 8)}`;
}

/**
 * True when a downloaded patch must be installed now: the server marked everything older than
 * `criticalAfter` as critical, the phone runs code from before then, and the patch is newer.
 * Missing or unreadable times never force a restart.
 */
export function isCriticalPatch(
  criticalAfter: string | undefined,
  runningCreatedAt: Date | null,
  downloadedCreatedAt: Date | null,
): boolean {
  if (!criticalAfter || !runningCreatedAt || !downloadedCreatedAt) {
    return false;
  }
  const cutoff = Date.parse(criticalAfter);
  if (!Number.isFinite(cutoff)) {
    return false;
  }
  return runningCreatedAt.getTime() < cutoff && downloadedCreatedAt.getTime() >= cutoff;
}
