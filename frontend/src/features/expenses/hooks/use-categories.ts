import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  readArrangedCategories,
  saveArrangedCategories,
} from '@/features/expenses/services/category-preferences.service';
import { loadTrips } from '@/features/expenses/services/expenses.service';
import type { Category } from '@/features/expenses/types/expense';
import {
  learnCategories,
  NO_HISTORY,
  orderCategories,
  type CategoryHistory,
} from '@/features/expenses/utils/guess-category';
import { cachedGroups } from '@/features/groups/services/groups.service';
import { logger } from '@/shared/logging/logger';

export interface CategoriesState {
  /** False until the person's past expenses are read, so tiles never jump under a finger. */
  readonly ready: boolean;
  readonly order: readonly Category[];
  readonly history: CategoryHistory;
  /** The ones the person placed themselves, in order (empty: all by most used). */
  readonly arranged: readonly Category[];
  readonly arrange: (order: readonly Category[]) => void;
}

/** The categories in the person's own order, learned from every trip on this phone. */
export function useCategories(uid: string, groupId: string): CategoriesState {
  const [history, setHistory] = useState<CategoryHistory | null>(null);
  const [arranged, setArranged] = useState<readonly Category[]>([]);

  // Read once per visit: the order stays put while someone is filling in the form.
  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      const saved = await readArrangedCategories();
      const groups = (await cachedGroups(uid)) ?? [];
      const trips = await loadTrips(
        uid,
        // This trip too: opened from a link, the trips list may not be on the phone yet.
        [...new Set([groupId, ...groups.map((g) => g.id)])],
      );
      if (!cancelled) {
        setArranged(saved);
        setHistory(learnCategories(Object.values(trips).flatMap((t) => t.expenses)));
      }
    }
    load().catch((error: unknown) => {
      logger.warn('use-categories', 'Learning categories failed', { error: String(error) });
      if (!cancelled) {
        setHistory(NO_HISTORY);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uid, groupId]);

  const arrange = useCallback((order: readonly Category[]) => {
    setArranged(order);
    void saveArrangedCategories(order);
  }, []);

  const known = history ?? NO_HISTORY;
  const order = useMemo(() => orderCategories(arranged, known.uses), [arranged, known]);
  return { ready: history !== null, order, history: known, arranged, arrange };
}
