import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_LABELS } from '@/features/expenses/types/expense';
import { personWords } from '@/shared/utils/person-words';
import type { CategorySpend, TripReport } from '@/features/report/utils/trip-report';
import { formatRupees, percentOf } from '@/shared/money/money';
import { Card } from '@/shared/ui/Card';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

/** Rows shown before the small ones fold into "2 more". One fold for one row saves nothing. */
const MAX_ROWS = 6;

interface Slice {
  readonly label: string;
  readonly amountPaise: number;
}

/** Spending by category as one bar and a short list, for the group or for one person. */
export function WhereItWent({
  report,
  person,
  names,
}: {
  report: TripReport;
  /** Whose side the report is from. */
  person: string;
  names: Readonly<Record<string, string>>;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const [view, setView] = useState<'group' | 'person'>('group');
  const [showAll, setShowAll] = useState(false);
  const { isYou, name } = personWords(person, names);

  const labelled = (list: readonly CategorySpend[]): Slice[] =>
    list.map((c) => ({ label: CATEGORY_LABELS[c.category], amountPaise: c.amountPaise }));
  const slices =
    view === 'group'
      ? labelled(report.groupByCategory)
      : [
          ...labelled(report.byCategory),
          ...report.covering.map((c) => ({
            label: `For ${personWords(c.member, names).name}`,
            amountPaise: c.amountPaise,
          })),
        ].sort((a, b) => b.amountPaise - a.amountPaise);
  const total = slices.reduce((sum, s) => sum + s.amountPaise, 0);
  const folds = slices.length > MAX_ROWS && !showAll;
  const rows = folds ? slices.slice(0, MAX_ROWS - 1) : slices;
  const rest = slices.slice(rows.length);
  const restPaise = rest.reduce((sum, s) => sum + s.amountPaise, 0);
  const colour = (i: number): string => palette.chart[i] ?? palette.textFaint;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Where it went</Text>
        <SegmentedTabs
          items={[
            { key: 'group', label: 'Group' },
            { key: 'person', label: names[person] ?? 'Former member' },
          ]}
          size="sm"
          value={view}
          onChange={setView}
          style={styles.tabs}
        />
      </View>
      {slices.length === 0 ? (
        <Text style={styles.label}>{isYou ? 'You' : name} had no part in any bill.</Text>
      ) : (
        <>
          <View style={styles.bar}>
            {rows.map((s, i) => (
              <View key={s.label} style={{ flex: s.amountPaise, backgroundColor: colour(i) }} />
            ))}
            {folds ? (
              <View style={{ flex: restPaise, backgroundColor: palette.textFaint }} />
            ) : null}
          </View>
          <View>
            {rows.map((s, i) => (
              <SliceRow key={s.label} {...s} total={total} colour={colour(i)} />
            ))}
            {folds ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Show ${rest.length} more categories`}
                hitSlop={8}
                onPress={() => setShowAll(true)}
              >
                <SliceRow
                  label={`${rest.length} more, tap to see`}
                  amountPaise={restPaise}
                  total={total}
                  colour={palette.textFaint}
                />
              </Pressable>
            ) : null}
          </View>
          {view === 'person' && report.coveredPaise > 0 ? (
            <Text style={styles.percent}>
              Friends pay {formatRupees(report.coveredPaise)} of this for {isYou ? 'you' : 'them'}.
            </Text>
          ) : null}
        </>
      )}
    </Card>
  );
}

function SliceRow({
  label,
  amountPaise,
  total,
  colour,
}: Slice & { total: number; colour: string }): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: colour }]} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.percent}>{percentOf(amountPaise, total)}%</Text>
      <Text style={styles.amount}>{formatRupees(amountPaise)}</Text>
    </View>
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
      justifyContent: 'space-between',
    },
    title: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    tabs: {
      width: 168,
    },
    bar: {
      flexDirection: 'row',
      gap: 2,
      height: 14,
      borderRadius: 7,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 24,
    },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 3,
    },
    label: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.text,
    },
    percent: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    amount: {
      minWidth: 84,
      textAlign: 'right',
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.text,
    },
  });
