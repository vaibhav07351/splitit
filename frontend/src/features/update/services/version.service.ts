import Constants from 'expo-constants';

import { apiErrorMeta, apiRequest } from '@/shared/api/client';
import { isCloudEnabled } from '@/shared/config/env';
import { logger } from '@/shared/logging/logger';
import { readPreference, writePreference } from '@/shared/storage/preferences';

/** What the server says about app versions (GET /v1/config). */
export interface VersionConfig {
  /** Older apps are blocked with "Update required". */
  minVersion?: string;
  /** The version live on the store. Older apps get a dismissible "update available" card. */
  latestVersion?: string;
  /** ISO time. Phones running code older than this install a newer patch at once. */
  criticalUpdateAfter?: string;
}

/** Where this install stands against the store. */
export type StoreStatus =
  | { kind: 'unknown' }
  | { kind: 'current' }
  | { kind: 'available'; latest: string }
  | { kind: 'required'; minimum: string };

/** "Later" on the update card hides it for this long, for that one version. */
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SNOOZE_KEY = 'updateSnooze';

/** Parse "1.2.3" (extra parts and suffixes ignored); null when it is not a version. */
export function parseVersion(raw: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(raw.trim());
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** True when `current` is older than `minimum`. Unparseable versions never block anyone. */
export function isBelow(current: string, minimum: string): boolean {
  const a = parseVersion(current);
  const b = parseVersion(minimum);
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < 3; i += 1) {
    if (a[i]! !== b[i]!) {
      return a[i]! < b[i]!;
    }
  }
  return false;
}

export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Compare this install with the server's versions. A missing config means "unknown". */
export function storeStatus(current: string, config: VersionConfig | null): StoreStatus {
  if (!config) {
    return { kind: 'unknown' };
  }
  if (typeof config.minVersion === 'string' && isBelow(current, config.minVersion)) {
    return { kind: 'required', minimum: config.minVersion };
  }
  if (typeof config.latestVersion === 'string' && isBelow(current, config.latestVersion)) {
    return { kind: 'available', latest: config.latestVersion };
  }
  return { kind: 'current' };
}

/**
 * Ask the server which versions it supports. Offline or unreachable gives null ("no answer"),
 * never "blocked": a phone in a parlour with no signal must keep scoring.
 */
export async function fetchVersionConfig(): Promise<VersionConfig | null> {
  if (!isCloudEnabled()) {
    return null;
  }
  try {
    return await apiRequest<VersionConfig>('/v1/config', { auth: false, timeoutMs: 8_000 });
  } catch (error) {
    logger.warn('version.service', 'Could not check the app versions', apiErrorMeta(error));
    return null;
  }
}

/** True while "Later" was pressed for this exact version less than SNOOZE_MS ago. */
export function isSnoozeActive(saved: string | null, version: string, now: number): boolean {
  if (!saved) {
    return false;
  }
  const [savedVersion, untilRaw] = saved.split('|');
  const until = Number(untilRaw);
  return savedVersion === version && Number.isFinite(until) && now < until;
}

export async function isStoreUpdateSnoozed(version: string): Promise<boolean> {
  return isSnoozeActive(await readPreference(SNOOZE_KEY), version, Date.now());
}

export async function snoozeStoreUpdate(version: string): Promise<void> {
  await writePreference(SNOOZE_KEY, `${version}|${Date.now() + SNOOZE_MS}`);
}
