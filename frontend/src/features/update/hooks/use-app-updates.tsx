import * as Updates from 'expo-updates';
import { usePathname } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

import {
  checkAndDownloadPatch,
  isCriticalPatch,
  patchesSupported,
  restartIntoPatch,
  runningCodeCreatedAt,
  runningPatchLabel,
} from '@/features/update/services/ota.service';
import { openPlayStoreListing } from '@/features/update/services/store-listing.service';
import {
  currentAppVersion,
  fetchVersionConfig,
  isStoreUpdateSnoozed,
  snoozeStoreUpdate,
  storeStatus,
  type StoreStatus,
  type VersionConfig,
} from '@/features/update/services/version.service';
import { logger } from '@/shared/logging/logger';
import { notify } from '@/shared/ui/notify';

/** A patch downloaded while the app is open is looked for again at most this often. */
const PATCH_RECHECK_MS = 30 * 60 * 1000;
/** How long "Installing an important fix" shows before the app restarts. */
const CRITICAL_RESTART_DELAY_MS = 3_000;
/** Form screens (an expense, a payment, a trip, a cover): a critical restart waits until the person leaves. */
const FORM_SCREENS = /^\/(expense|settle|trip\/(new|edit|cover))(\/|$)/;

/** What the top-of-app update notice should say, most urgent first; null shows nothing. */
export type UpdateNotice =
  | { kind: 'critical-installing' }
  | { kind: 'critical-waiting' }
  | { kind: 'patch-ready' }
  | { kind: 'store-available'; latest: string }
  | null;

/** Result of "Check for updates" in Settings. */
export type CheckOutcome =
  | { kind: 'restarting' }
  | { kind: 'store'; latest: string }
  | { kind: 'current' }
  | { kind: 'offline' };

interface AppUpdates {
  store: StoreStatus;
  notice: UpdateNotice;
  checkNow: () => Promise<CheckOutcome>;
  restartNow: () => Promise<void>;
  dismissNotice: () => Promise<void>;
  /** Opens the Play Store listing; rejects when it cannot be opened. */
  openStore: () => Promise<void>;
  /** "0.1.0", or "0.1.0 (patch 1a2b3c4d)" when running a patch. */
  versionLabel: string;
}

const AppUpdatesContext = createContext<AppUpdates | null>(null);

function reloadWebPage(): void {
  (globalThis as { location?: { reload: () => void } }).location?.reload();
}

function downloadedCreatedAt(
  update: Updates.UseUpdatesReturnType['downloadedUpdate'],
): Date | null {
  return update?.createdAt ?? null;
}

/**
 * Keeps the app's update state: the store version check (start and every return to the app),
 * patches downloaded in the background, critical patches, and the Settings "Check for updates".
 * Offline never blocks anyone: a failed check just means "nothing to say".
 */
export function AppUpdatesProvider({ children }: { children: ReactNode }): ReactNode {
  const pathname = usePathname();
  const updates = Updates.useUpdates();
  const [config, setConfig] = useState<VersionConfig | null>(null);
  const [storeSnoozed, setStoreSnoozed] = useState(false);
  const [patchDismissed, setPatchDismissed] = useState(false);
  const lastPatchCheck = useRef(0);

  const refreshStore = useCallback(async (): Promise<VersionConfig | null> => {
    const next = await fetchVersionConfig();
    if (next) {
      setConfig(next);
      const status = storeStatus(currentAppVersion(), next);
      setStoreSnoozed(status.kind === 'available' && (await isStoreUpdateSnoozed(status.latest)));
    }
    return next;
  }, []);

  // Start, and every return to the app: versions every time (cheap), patches at most every
  // 30 minutes (launch already checks, as set in app.config).
  useEffect(() => {
    lastPatchCheck.current = Date.now();
    void refreshStore();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        return;
      }
      void refreshStore();
      if (patchesSupported() && Date.now() - lastPatchCheck.current >= PATCH_RECHECK_MS) {
        lastPatchCheck.current = Date.now();
        checkAndDownloadPatch().catch(() => {
          // Already logged by ota.service; the next return to the app tries again.
        });
      }
    });
    return () => sub.remove();
  }, [refreshStore]);

  const store = useMemo(() => storeStatus(currentAppVersion(), config), [config]);
  const patchReady = patchesSupported() && updates.isUpdatePending;
  const critical =
    patchReady &&
    isCriticalPatch(
      config?.criticalUpdateAfter,
      runningCodeCreatedAt(),
      downloadedCreatedAt(updates.downloadedUpdate),
    );
  const onForm = FORM_SCREENS.test(pathname);

  // A critical patch installs by itself, but never in the middle of filling in a form.
  useEffect(() => {
    if (!critical || onForm) {
      return undefined;
    }
    const timer = setTimeout(() => {
      restartIntoPatch().catch((error: unknown) => {
        logger.error('use-app-updates', 'Critical restart failed', { error: String(error) });
      });
    }, CRITICAL_RESTART_DELAY_MS);
    return () => clearTimeout(timer);
  }, [critical, onForm]);

  const notice = useMemo<UpdateNotice>(() => {
    if (critical) {
      return { kind: onForm ? 'critical-waiting' : 'critical-installing' };
    }
    if (patchReady && !patchDismissed) {
      return { kind: 'patch-ready' };
    }
    if (Platform.OS !== 'web' && store.kind === 'available' && !storeSnoozed) {
      return { kind: 'store-available', latest: store.latest };
    }
    return null;
  }, [critical, onForm, patchReady, patchDismissed, store, storeSnoozed]);

  const restartNow = useCallback(async (): Promise<void> => {
    if (Platform.OS === 'web') {
      reloadWebPage();
      return;
    }
    await restartIntoPatch();
  }, []);

  const dismissNotice = useCallback(async (): Promise<void> => {
    if (notice?.kind === 'patch-ready') {
      // Still installed at the next launch; just stop showing the bar this session.
      setPatchDismissed(true);
    } else if (notice?.kind === 'store-available') {
      setStoreSnoozed(true);
      await snoozeStoreUpdate(notice.latest);
    }
  }, [notice]);

  const checkNow = useCallback(async (): Promise<CheckOutcome> => {
    if (Platform.OS === 'web') {
      // The website always serves the newest build; a reload picks it up.
      reloadWebPage();
      return { kind: 'restarting' };
    }
    let patchFailed = false;
    try {
      lastPatchCheck.current = Date.now();
      if ((await checkAndDownloadPatch()) === 'downloaded' || patchReady) {
        notify.info('Installing the latest fix', 'SplitOuting restarts in a moment.');
        await restartIntoPatch();
        return { kind: 'restarting' };
      }
    } catch {
      // Logged by ota.service; reported to the person as "could not check" below.
      patchFailed = true;
    }
    const latest = storeStatus(currentAppVersion(), await refreshStore());
    if (latest.kind === 'required') {
      return { kind: 'store', latest: latest.minimum };
    }
    if (latest.kind === 'available') {
      return { kind: 'store', latest: latest.latest };
    }
    if (latest.kind === 'unknown' || patchFailed) {
      return { kind: 'offline' };
    }
    return { kind: 'current' };
  }, [patchReady, refreshStore]);

  const value = useMemo<AppUpdates>(() => {
    const patch = runningPatchLabel();
    const version = currentAppVersion();
    return {
      store,
      notice,
      checkNow,
      restartNow,
      dismissNotice,
      openStore: openPlayStoreListing,
      versionLabel: patch ? `${version} (${patch})` : version,
    };
  }, [store, notice, checkNow, restartNow, dismissNotice]);
  return <AppUpdatesContext.Provider value={value}>{children}</AppUpdatesContext.Provider>;
}

export function useAppUpdates(): AppUpdates {
  const value = useContext(AppUpdatesContext);
  if (!value) {
    throw new Error('useAppUpdates must be used inside AppUpdatesProvider');
  }
  return value;
}
