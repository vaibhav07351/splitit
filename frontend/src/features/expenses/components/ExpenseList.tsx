import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_LABELS, type Expense } from '@/features/expenses/types/expense';
import { CATEGORY_DISPLAY } from '@/features/expenses/utils/category-display';
import { formatRupees } from '@/shared/money/money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { formatDay } from '@/shared/utils/datetime';
import { personWords } from '@/shared/utils/person-words';
import { SEP } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

interface ExpenseListProps {
  expenses: readonly Expense[];
  /** Whose share each row shows. */
  person: string;
  names: Readonly<Record<string, string>>;
  pendingKeys: ReadonlySet<string>;
  onOpen: (expense: Expense) => void;
  onAdd: () => void;
}

/** Every expense with its full total and one person's share, even ones they were not in. */
export function ExpenseList({
  expenses,
  person,
  names,
  pendingKeys,
  onOpen,
  onAdd,
}: ExpenseListProps): ReactNode {
  const styles = useStyles(makeStyles);
  if (expenses.length === 0) {
    return (
      <EmptyState
        icon="receipt-outline"
        title="No expenses yet"
        message="Add the first one and the report fills in by itself."
        actionLabel="Add expense"
        onAction={onAdd}
      />
    );
  }
  const { isYou, possessive } = personWords(person, names);
  // The personal ones on this phone are yours: no part of a friend's trip.
  const shown = isYou ? expenses : expenses.filter((e) => e.kind === 'shared');
  return (
    <View>
      {shown.map((e) => (
        <ExpenseRow
          key={e.id}
          expense={e}
          person={person}
          names={names}
          pending={pendingKeys.has(`expense:${e.id}`)}
          onPress={() => onOpen(e)}
        />
      ))}
      <Text style={styles.footnote}>
        Totals are the full bill, with {possessive} share under each.
      </Text>
    </View>
  );
}

function ExpenseRow({
  expense,
  person,
  names,
  pending,
  onPress,
}: {
  expense: Expense;
  person: string;
  names: Readonly<Record<string, string>>;
  pending: boolean;
  onPress: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  // First name only: a long full name would push out who paid.
  const name = personWords(person, names).name.split(' ')[0];
  const share = expense.shares.find((s) => s.member === person)?.amount ?? 0;
  const payer = expense.payers[0]?.member ?? '';
  const who =
    expense.kind === 'personal'
      ? 'Only you see it'
      : `${names[payer] ?? 'Someone'} paid${SEP}${peopleLabel(expense, names)}`;
  const shareText =
    expense.kind === 'personal' || share > 0
      ? `${name} ${formatRupees(share)}`
      : `${name}: not in it`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${expense.title}, ${CATEGORY_LABELS[expense.category]}, ${formatRupees(expense.amountPaise)}, ${shareText}${pending ? ', waiting to sync' : ''}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <MaterialCommunityIcons
        name={CATEGORY_DISPLAY[expense.category].icon}
        size={20}
        color={palette.textMuted}
        accessibilityLabel={CATEGORY_LABELS[expense.category]}
      />
      <View style={styles.left}>
        <Text style={styles.title} numberOfLines={1}>
          {expense.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {formatDay(expense.spentAt)}
          {SEP}
          {who}
        </Text>
      </View>
      <View style={styles.right}>
        <View style={styles.total}>
          {pending ? (
            <Ionicons
              name="cloud-upload-outline"
              size={14}
              color={palette.textFaint}
              accessibilityLabel="Waiting to sync"
            />
          ) : null}
          <Text style={styles.amount}>{formatRupees(expense.amountPaise)}</Text>
        </View>
        <Text style={[styles.meta, share === 0 && expense.kind === 'shared' && styles.faint]}>
          {shareText}
        </Text>
      </View>
    </Pressable>
  );
}

function peopleLabel(e: Expense, names: Readonly<Record<string, string>>): string {
  const ids = e.shares.map((s) => s.member);
  if (ids.length <= 2) {
    return ids.map((id) => names[id] ?? 'Former member').join(', ');
  }
  return `${ids.length} people`;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: spacing.sm,
      minHeight: TOUCH_TARGET,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    pressed: {
      opacity: 0.6,
    },
    left: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    right: {
      alignItems: 'flex-end',
      gap: 2,
    },
    total: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    title: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    amount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    meta: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    faint: {
      color: c.textFaint,
    },
    footnote: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textFaint,
      marginTop: spacing.md,
      textAlign: 'center',
    },
  });
