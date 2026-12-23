import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_LABELS, type Expense } from '@/features/expenses/types/expense';
import { formatRupees } from '@/shared/money/money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { formatDay } from '@/shared/utils/datetime';
import { SEP } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

interface ExpenseListProps {
  expenses: readonly Expense[];
  me: string;
  names: Readonly<Record<string, string>>;
  pendingKeys: ReadonlySet<string>;
  onOpen: (expense: Expense) => void;
  onAdd: () => void;
}

/** Every expense of the trip with its full total and your share, even ones you were not in. */
export function ExpenseList({
  expenses,
  me,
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
        message='Add the first one, or type it in one line like "1300 paragliding video me + vimal".'
        actionLabel="Add expense"
        onAction={onAdd}
      />
    );
  }
  return (
    <View>
      {expenses.map((e) => (
        <ExpenseRow
          key={e.id}
          expense={e}
          me={me}
          names={names}
          pending={pendingKeys.has(`expense:${e.id}`)}
          onPress={() => onOpen(e)}
        />
      ))}
      <Text style={styles.footnote}>Totals are the full bill. Your share is what it cost you.</Text>
    </View>
  );
}

function ExpenseRow({
  expense,
  me,
  names,
  pending,
  onPress,
}: {
  expense: Expense;
  me: string;
  names: Readonly<Record<string, string>>;
  pending: boolean;
  onPress: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const myShare = expense.shares.find((s) => s.member === me)?.amount ?? 0;
  const payer = expense.payers[0]?.member ?? '';
  const who =
    expense.kind === 'personal'
      ? 'Personal, only you see it'
      : `${names[payer] ?? 'Someone'} paid${SEP}${peopleLabel(expense, me, names)}`;
  const shareText =
    expense.kind === 'personal' || myShare > 0 ? `you ${formatRupees(myShare)}` : 'you: not in it';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${expense.title}, ${formatRupees(expense.amountPaise)}, ${shareText}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.left}>
        <Text style={styles.title} numberOfLines={1}>
          {expense.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {who}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {CATEGORY_LABELS[expense.category]}
          {SEP}
          {formatDay(expense.spentAt)}
          {pending ? `${SEP}waiting to sync` : ''}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.amount}>{formatRupees(expense.amountPaise)}</Text>
        <Text style={[styles.meta, myShare === 0 && expense.kind === 'shared' && styles.faint]}>
          {shareText}
        </Text>
        {pending ? (
          <Ionicons
            name="cloud-upload-outline"
            size={14}
            color={palette.textFaint}
            accessibilityLabel="Waiting to sync"
          />
        ) : null}
      </View>
    </Pressable>
  );
}

function peopleLabel(e: Expense, me: string, names: Readonly<Record<string, string>>): string {
  const ids = e.shares.map((s) => s.member);
  if (ids.length <= 2) {
    return ids.map((id) => (id === me ? 'You' : (names[id] ?? 'Former member'))).join(', ');
  }
  return `${ids.length} people`;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.md,
      paddingVertical: spacing.sm + 2,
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
