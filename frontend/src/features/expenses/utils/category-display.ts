import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { Category } from '@/features/expenses/types/expense';

interface CategoryDisplay {
  /** Short enough for one line on a small tile. */
  readonly short: string;
  readonly icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
}

export const CATEGORY_DISPLAY: Record<Category, CategoryDisplay> = {
  food: { short: 'Food', icon: 'silverware-fork-knife' },
  drinks: { short: 'Drinks', icon: 'glass-mug-variant' },
  snacks: { short: 'Tea, snack', icon: 'coffee-outline' },
  stay: { short: 'Stay', icon: 'bed-outline' },
  fuel: { short: 'Fuel', icon: 'gas-station-outline' },
  travel: { short: 'Travel', icon: 'bus' },
  local_transport: { short: 'Cab, auto', icon: 'taxi' },
  sightseeing: { short: 'Sights', icon: 'camera-outline' },
  adventure: { short: 'Adventure', icon: 'image-filter-hdr' },
  shopping: { short: 'Shopping', icon: 'shopping-outline' },
  entertainment: { short: 'Fun', icon: 'party-popper' },
  religious: { short: 'Temple', icon: 'temple-hindu' },
  fees: { short: 'Tickets', icon: 'ticket-confirmation-outline' },
  other: { short: 'Other', icon: 'dots-horizontal' },
};
