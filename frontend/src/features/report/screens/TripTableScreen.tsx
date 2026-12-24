import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { CATEGORY_LABELS, type Category } from '@/features/expenses/types/expense';
import { useTripReport } from '@/features/report/hooks/use-trip-report';
import { tableRows, tableTotals } from '@/features/report/utils/trip-table';
import { formatPlain, formatRupees } from '@/shared/money/money';
import { useLayout } from '@/shared/hooks/use-layout';
import { Chip } from '@/shared/ui/Chip';
import { EmptyState } from '@/shared/ui/EmptyState';
import { LoadGate } from '@/shared/ui/LoadGate';
import { Screen } from '@/shared/ui/Screen';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { formatDay } from '@/shared/utils/datetime';
import { SEP } from '@/shared/utils/text';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

const VIEWS = [
  { key: 'share' as const, label: "Each person's share" },
  { key: 'paid' as const, label: 'Who paid' },
];

const NAME_WIDTH = 112;
const MIN_COLUMN = 66;

/** The trip as a spreadsheet: every bill by person, with totals that follow what is shown. */
export function TripTableScreen({ groupId }: { groupId: string }): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const { user } = useSession();
  const { report, settle, trip, names, load } = useTripReport(user?.id ?? '', groupId);
  const { width } = useLayout();
  const [view, setView] = useState<'share' | 'paid'>('share');
  const [hidden, setHidden] = useState<readonly Category[]>([]);

  const all = useMemo(() => tableRows(trip.expenses), [trip.expenses]);
  const rows = useMemo(() => all.filter((r) => !hidden.includes(r.category)), [all, hidden]);
  const totals = useMemo(() => tableTotals(rows), [rows]);

  const people = report?.people ?? [];
  const column = Math.max(
    MIN_COLUMN,
    Math.floor((width - spacing.md * 2 - NAME_WIDTH) / Math.max(1, people.length)),
  );
  const signed = (paise: number): string => `${paise > 0 ? '+' : ''}${formatPlain(paise)}`;
  const kept = (paise: number): string => (paise === 0 ? '-' : signed(paise));

  const summary = [
    { label: 'Share', cells: people.map((p) => formatPlain(totals.share[p.member] ?? 0)) },
    { label: 'Paid', cells: people.map((p) => formatPlain(totals.paid[p.member] ?? 0)) },
    {
      label: 'Paid - share',
      cells: people.map((p) =>
        signed((totals.paid[p.member] ?? 0) - (totals.share[p.member] ?? 0)),
      ),
    },
  ];
  // Covering and payments are about the whole trip, so they only add up with every bill shown.
  if (hidden.length === 0 && settle) {
    const cover = people.map((p) => p.coveredPaise - p.coveringPaise);
    const now = people.map((p) => settle.balances[p.member] ?? 0);
    const sent = people.map((p, i) => now[i]! - (p.paidPaise - p.sharePaise + cover[i]!));
    if (cover.some((c) => c !== 0)) {
      summary.push({ label: 'Covering', cells: cover.map(kept) });
    }
    if (sent.some((s) => s !== 0)) {
      summary.push({ label: 'Payments', cells: sent.map(kept) });
    }
    summary.push({ label: 'Now', cells: now.map(signed) });
  }

  return (
    <Screen contentStyle={styles.content}>
      <LoadGate load={load} loadingLabel="Opening the table" errorTitle="Couldn't open the table">
        {all.length === 0 ? (
          <EmptyState
            icon="grid-outline"
            title="Nothing to add up yet"
            message="Shared expenses show here, one row each."
          />
        ) : (
          <View style={styles.root}>
            <View style={styles.chips}>
              {(report?.groupByCategory ?? []).map(({ category }) => (
                <Chip
                  key={category}
                  label={CATEGORY_LABELS[category]}
                  selected={!hidden.includes(category)}
                  onPress={() =>
                    setHidden(
                      hidden.includes(category)
                        ? hidden.filter((c) => c !== category)
                        : [...hidden, category],
                    )
                  }
                />
              ))}
            </View>
            <Text style={typography.caption}>
              {hidden.length === 0
                ? `${rows.length} bills, ${formatRupees(totals.totalPaise)}. Tap a category to leave it out.`
                : `${rows.length} of ${all.length} bills, ${formatRupees(totals.totalPaise)} of ${formatRupees(report?.groupTotalPaise ?? 0)}.`}
            </Text>
            <SegmentedTabs items={VIEWS} size="sm" value={view} onChange={setView} />
            <View style={styles.table}>
              <View style={styles.names}>
                <View style={styles.row}>
                  <Text style={styles.head}>In rupees</Text>
                </View>
                {summary.map((s) => (
                  <View key={s.label} style={[styles.row, styles.summary]}>
                    <Text style={styles.strong} numberOfLines={1}>
                      {s.label}
                    </Text>
                  </View>
                ))}
                {rows.map((r) => (
                  <View key={r.id} style={[styles.row, styles.bill]}>
                    <Text style={styles.strong} numberOfLines={1}>
                      {r.title}
                    </Text>
                    <Text style={styles.head} numberOfLines={1}>
                      {formatPlain(r.totalPaise)}
                      {SEP}
                      {formatDay(r.spentAt)}
                    </Text>
                  </View>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={[styles.row, styles.cells]}>
                    {people.map((p) => (
                      <Text
                        key={p.member}
                        style={[styles.head, { width: column }, styles.right]}
                        numberOfLines={1}
                      >
                        {names[p.member] ?? 'Former'}
                      </Text>
                    ))}
                  </View>
                  {summary.map((s) => (
                    <View key={s.label} style={[styles.row, styles.cells, styles.summary]}>
                      {s.cells.map((text, i) => (
                        <Text
                          key={people[i]!.member}
                          style={[styles.strong, { width: column }, styles.right]}
                          numberOfLines={1}
                        >
                          {text}
                        </Text>
                      ))}
                    </View>
                  ))}
                  {rows.map((r) => (
                    <View key={r.id} style={[styles.row, styles.cells, styles.bill]}>
                      {people.map((p) => {
                        const amount = r[view][p.member] ?? 0;
                        return (
                          <Text
                            key={p.member}
                            style={[
                              styles.value,
                              { width: column },
                              styles.right,
                              amount === 0 && styles.none,
                            ]}
                            numberOfLines={1}
                          >
                            {amount === 0 ? '-' : formatPlain(amount)}
                          </Text>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          </View>
        )}
      </LoadGate>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    content: {
      paddingTop: 12,
    },
    root: {
      gap: 10,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    table: {
      flexDirection: 'row',
    },
    names: {
      width: NAME_WIDTH,
    },
    row: {
      height: 32,
      justifyContent: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    cells: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    summary: {
      backgroundColor: c.cardHighlight,
    },
    bill: {
      height: 42,
    },
    head: {
      fontFamily: fonts.body,
      fontSize: typeScale.label,
      color: c.textMuted,
    },
    strong: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.caption,
      color: c.text,
    },
    value: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.text,
    },
    right: {
      textAlign: 'right',
      paddingLeft: 4,
    },
    none: {
      color: c.textFaint,
    },
  });
