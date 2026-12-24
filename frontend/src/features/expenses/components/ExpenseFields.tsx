import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AmountCard } from '@/features/expenses/components/AmountCard';
import { ArrangeCategoriesSheet } from '@/features/expenses/components/ArrangeCategoriesSheet';
import { CategoryGrid } from '@/features/expenses/components/CategoryGrid';
import { PeopleTiles } from '@/features/expenses/components/PeopleTiles';
import type { CategoriesState } from '@/features/expenses/hooks/use-categories';
import { CATEGORY_LABELS, type Category } from '@/features/expenses/types/expense';
import { exactRemaining, type ExpenseForm } from '@/features/expenses/utils/expense-form';
import { formatRupees } from '@/shared/money/money';
import { ChoiceRow } from '@/shared/ui/ChoiceRow';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

const MODES = [
  { key: 'equal' as const, label: 'Equally' },
  { key: 'exact' as const, label: 'Exact amounts' },
  { key: 'personal' as const, label: 'Just mine' },
];

interface ExpenseFieldsProps {
  form: ExpenseForm;
  onChange: (patch: Partial<ExpenseForm>) => void;
  /** The one that will be saved: picked, or guessed from the name. */
  category: Category;
  categories: CategoriesState;
  people: readonly { readonly id: string; readonly name: string }[];
  /** Paise per person, in `form.memberIds` order; empty while the form isn't valid. */
  shares: readonly number[];
}

/** Category first, then how much, who paid and who shares it, with each person's part big. */
export function ExpenseFields({
  form,
  onChange,
  category,
  categories,
  people,
  shares,
}: ExpenseFieldsProps): ReactNode {
  const styles = useStyles(makeStyles);
  const [arranging, setArranging] = useState(false);
  const exact = form.method === 'exact';
  const ids = form.memberIds;

  // Kept in the order people are shown, so the odd paisa always lands on the same person.
  const setMembers = (keep: (id: string) => boolean): void =>
    onChange({ memberIds: people.map((p) => p.id).filter(keep) });

  return (
    <View style={styles.root}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>What was it?</Text>
        <Text style={styles.why} numberOfLines={1}>
          {whyCategory(form, category)}
        </Text>
        <LinkText label="Arrange" onPress={() => setArranging(true)} />
      </View>
      <CategoryGrid
        order={categories.order}
        selected={[category]}
        onPress={(pickedCategory) => onChange({ pickedCategory })}
      />
      <AmountCard
        amountText={form.amountText}
        title={form.title}
        onAmount={(amountText) => onChange({ amountText })}
        onTitle={(title) => onChange({ title })}
      />
      <SegmentedTabs
        items={MODES}
        size="sm"
        value={form.personal ? 'personal' : form.method}
        onChange={(mode) =>
          onChange(mode === 'personal' ? { personal: true } : { personal: false, method: mode })
        }
      />

      {form.personal ? (
        <View style={styles.personal}>
          <Text style={styles.each}>{shares[0] ? formatRupees(shares[0]) : 'Only yours'}</Text>
          <Text style={styles.personalText}>
            Only you see this. It counts in what the trip cost you, and nobody owes anything for it.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.title}>Paid by</Text>
          <ChoiceRow
            items={people.map((p) => ({
              id: p.id,
              label: p.name,
              accessibilityLabel: `${p.name} paid`,
            }))}
            value={form.payerId}
            onPick={(payerId) => onChange({ payerId })}
          />
          <View style={[styles.titleRow, styles.shareRow]}>
            <View style={styles.sharedBy}>
              <Text style={styles.title}>{sharedBy(ids.length, people.length)}</Text>
              {ids.length < people.length ? (
                <LinkText label="Everyone" onPress={() => setMembers(() => true)} />
              ) : null}
            </View>
            <Text style={styles.each} numberOfLines={1} accessibilityLiveRegion="polite">
              {exact ? exactStatus(form) : equalStatus(shares)}
            </Text>
          </View>
          <PeopleTiles
            people={people.map((p) => {
              const on = ids.includes(p.id);
              const share = shares[ids.indexOf(p.id)] ?? 0;
              return { ...p, on, detail: on ? formatRupees(share) : 'Not in it' };
            })}
            onToggle={(id) => setMembers((other) => ids.includes(other) !== (other === id))}
            typed={
              exact
                ? {
                    value: (id) => form.exactText[id] ?? '',
                    onChange: (id, text) =>
                      onChange({ exactText: { ...form.exactText, [id]: text } }),
                  }
                : undefined
            }
          />
        </>
      )}
      <ArrangeCategoriesSheet
        visible={arranging}
        onClose={() => setArranging(false)}
        order={categories.order}
        arranged={categories.arranged}
        onArrange={categories.arrange}
      />
    </View>
  );
}

/** Says where the highlighted category came from, so a guess never looks like a mystery. */
function whyCategory(form: ExpenseForm, category: Category): string {
  if (form.pickedCategory) {
    return CATEGORY_LABELS[category];
  }
  return category === 'other' ? 'Tap one, or type a name' : `Guessed ${CATEGORY_LABELS[category]}`;
}

function sharedBy(count: number, everyone: number): string {
  if (count === 0) {
    return 'Who shares it?';
  }
  if (count === everyone) {
    return 'Shared by everyone';
  }
  return count === 1 ? 'Only 1 person' : `Shared by ${count}`;
}

function equalStatus(shares: readonly number[]): string {
  if (shares.length === 0) {
    return '';
  }
  const least = Math.min(...shares);
  // An odd paisa goes to the first person; the tiles show who has it.
  return `${least < Math.max(...shares) ? '~' : ''}${formatRupees(least)} each`;
}

function exactStatus(form: ExpenseForm): string {
  const left = exactRemaining(form);
  if (left === 0) {
    return form.amountText ? 'Adds up' : '';
  }
  return left > 0 ? `${formatRupees(left)} left` : `${formatRupees(-left)} too much`;
}

function LinkText({ label, onPress }: { label: string; onPress: () => void }): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onPress}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      gap: 10,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    title: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    why: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    link: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.primary,
    },
    // As tall as the amount, so nothing moves when it appears.
    shareRow: {
      minHeight: 30,
    },
    sharedBy: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    each: {
      fontFamily: fonts.display,
      fontSize: typeScale.display,
      lineHeight: 30,
      color: c.primary,
    },
    personal: {
      backgroundColor: c.cardHighlight,
      borderRadius: radii.md,
      padding: spacing.md,
      gap: spacing.xs,
    },
    personalText: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      lineHeight: 19,
      color: c.textMuted,
    },
  });
