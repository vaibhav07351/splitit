import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PeopleTiles } from '@/features/expenses/components/PeopleTiles';
import type { CoverPart } from '@/shared/money/ledger';
import { formatRupees } from '@/shared/money/money';
import { Card } from '@/shared/ui/Card';
import { plural } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

interface CoverPartCardProps {
  title: string;
  part: CoverPart;
  /** Who can pay, and who is picked. */
  people: readonly { readonly id: string; readonly name: string }[];
  payers: readonly string[];
  onTogglePayer: (id: string) => void;
  /** Set for a part with chosen expenses; "everything else" has neither. */
  onPick?: () => void;
  onRemove?: () => void;
}

/** One part of a cover: what it is, what it comes to, and who pays it. */
export function CoverPartCard({
  title,
  part,
  people,
  payers,
  onTogglePayer,
  onPick,
  onRemove,
}: CoverPartCardProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const count = plural(part.billCount, 'expense');
  const amountOf = (id: string): number => part.portions.find((p) => p.member === id)?.amount ?? 0;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.total}>{formatRupees(part.total)}</Text>
        {onRemove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${title}`}
            hitSlop={12}
            onPress={onRemove}
          >
            <Ionicons name="close" size={20} color={palette.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {onPick ? (
        <Pressable accessibilityRole="button" hitSlop={10} onPress={onPick}>
          <Text style={styles.link}>{count}. Change which ones</Text>
        </Pressable>
      ) : (
        <Text style={styles.hint}>{count}, and any you add later</Text>
      )}
      <PeopleTiles
        compact
        people={people.map((p) => {
          const on = payers.includes(p.id);
          return { ...p, on, detail: on ? formatRupees(amountOf(p.id)) : 'Tap to pay' };
        })}
        onToggle={onTogglePayer}
      />
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      paddingVertical: 12,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    title: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    total: {
      fontFamily: fonts.display,
      fontSize: typeScale.title3,
      color: c.text,
    },
    hint: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    link: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.primary,
    },
  });
