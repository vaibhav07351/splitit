import type { ReactNode } from 'react';

import type { PersonCost } from '@/features/report/utils/trip-report';
import { formatRupeesRounded } from '@/shared/money/money';
import { ChoiceRow } from '@/shared/ui/ChoiceRow';

/** What the trip cost each person; tap one to see the trip from their side. */
export function PersonPicker({
  costs,
  names,
  value,
  onPick,
}: {
  costs: readonly PersonCost[];
  names: Readonly<Record<string, string>>;
  value: string;
  onPick: (member: string) => void;
}): ReactNode {
  return (
    <ChoiceRow
      variant="soft"
      value={value}
      onPick={onPick}
      items={costs.map(({ member, costPaise }) => {
        const label = names[member] ?? 'Former member';
        const detail = formatRupeesRounded(costPaise);
        return { id: member, label, detail, accessibilityLabel: `${label}, trip cost ${detail}` };
      })}
    />
  );
}
