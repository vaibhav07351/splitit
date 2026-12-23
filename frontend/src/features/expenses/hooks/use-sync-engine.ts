import { useEffect } from 'react';
import { AppState } from 'react-native';

import { stopSync, syncAll } from '@/features/expenses/services/expenses.service';
import { isOnline, startConnectivity, subscribeConnectivity } from '@/shared/sync/connectivity';

/**
 * Keeps changes flowing while someone is signed in: sends waiting changes at start, when the
 * network comes back and when the app returns to the front. Stops when they sign out.
 */
export function useSyncEngine(uid: string | null): void {
  useEffect(() => {
    if (!uid) {
      stopSync();
      return undefined;
    }
    startConnectivity();
    void syncAll(uid);
    const offConnectivity = subscribeConnectivity((online) => {
      if (online) {
        void syncAll(uid);
      }
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active' && isOnline()) {
        void syncAll(uid);
      }
    });
    return () => {
      offConnectivity();
      appState.remove();
      stopSync();
    };
  }, [uid]);
}
