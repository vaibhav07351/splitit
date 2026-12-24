import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { toggleBill, toggleCategory } from '@/features/cover/utils/cover-draft';
import { CATEGORIES, CATEGORY_LABELS, type Expense } from '@/features/expenses/types/expense';
import { coverRuleIndex, type Cover } from '@/shared/money/ledger';
import { formatRupees } from '@/shared/money/money';
import { BottomSheet } from '@/shared/ui/BottomSheet';
import { Button } from '@/shared/ui/Button';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import {
  fonts,
  makeTypography,
  spacing,
  TOUCH_TARGET,
  typeScale,
  type Palette,
} from '@/theme/tokens';

interface PickExpensesSheetProps {
  /** The part being filled, or null when the sheet is closed. */
  part: number | null;
  cover: Cover;
  /** The covered person's bills. */
  bills: readonly Expense[];
  onChange: (cover: Cover) => void;
  onClose: () => void;
}

/** Tick whole categories (later bills follow too) or single bills for one part of a cover. */
export function PickExpensesSheet({
  part,
  cover,
  bills,
  onChange,
  onClose,
}: PickExpensesSheetProps): ReactNode {
  const typography = useStyles(makeTypography);
  const styles = useStyles(makeStyles);
  const rule = part === null ? undefined : cover.exceptions[part];
  const shareOf = (b: Expense): number =>
    b.shares.find((s) => s.member === cover.member)?.amount ?? 0;
  // Categories with bills first; the empty ones can still be picked for bills to come.
  const groups = CATEGORIES.map((category) => ({
    category,
    items: bills.filter((b) => b.category === category),
  })).sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0));

  return (
    <BottomSheet visible={part !== null} title="Which expenses?" onClose={onClose}>
      <Text style={typography.caption}>
        Tick a whole category and later bills follow by themselves, or tick single bills.
      </Text>
      {part !== null && rule
        ? groups.map(({ category, items }) => (
            <View key={category} style={styles.group}>
              <TickRow
                strong
                label={CATEGORY_LABELS[category]}
                amount={items.length > 0 ? items.reduce((sum, b) => sum + shareOf(b), 0) : null}
                on={rule.categories.includes(category)}
                onPress={() => onChange(toggleCategory(cover, part, category, bills))}
              />
              {items.map((b) => (
                <TickRow
                  key={b.id}
                  label={b.title}
                  amount={shareOf(b)}
                  on={coverRuleIndex(cover, b) === part}
                  onPress={() => onChange(toggleBill(cover, part, b, bills))}
                />
              ))}
            </View>
          ))
        : null}
      <Button label="Done" onPress={onClose} />
    </BottomSheet>
  );
}

function TickRow({
  label,
  amount,
  on,
  strong = false,
  onPress,
}: {
  label: string;
  amount: number | null;
  on: boolean;
  strong?: boolean;
  onPress: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={amount === null ? label : `${label}, ${formatRupees(amount)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !strong && styles.indent, pressed && styles.pressed]}
    >
      <Ionicons
        name={on ? 'checkbox' : 'square-outline'}
        size={22}
        color={on ? palette.primary : palette.textFaint}
      />
      <Text style={[styles.label, strong && styles.strong]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.amount}>{amount === null ? 'none yet' : formatRupees(amount)}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    group: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: TOUCH_TARGET,
    },
    indent: {
      paddingLeft: spacing.lg,
    },
    pressed: {
      opacity: 0.6,
    },
    label: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.body,
      fontSize: typeScale.body,
      color: c.text,
    },
    strong: {
      fontFamily: fonts.bodySemiBold,
    },
    amount: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
  });
