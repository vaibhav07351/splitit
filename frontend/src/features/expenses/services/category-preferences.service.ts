import { CATEGORIES, type Category } from '@/features/expenses/types/expense';
import { readPreference, writePreference } from '@/shared/storage/preferences';

/** The categories the person put first, in their order. Saved on this phone only. */
const ARRANGED_KEY = 'categoryOrder';

export async function readArrangedCategories(): Promise<Category[]> {
  const saved = ((await readPreference(ARRANGED_KEY)) ?? '').split(',');
  // Looked up in the known list, so a category this version doesn't have is dropped.
  return saved.flatMap((name) => CATEGORIES.filter((c) => c === name));
}

export function saveArrangedCategories(order: readonly Category[]): Promise<void> {
  return writePreference(ARRANGED_KEY, order.length > 0 ? order.join(',') : null);
}
