import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CATEGORY_LABELS } from '@/features/expenses/types/expense';
import type { TripReport } from '@/features/report/utils/trip-report';
import { formatRupees, percentOf } from '@/shared/money/money';
import { SEP } from '@/shared/utils/text';
import { Card } from '@/shared/ui/Card';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface ReportViewProps {
  report: TripReport;
  /** My balance: negative = I owe, positive = I get back. */
  myBalance: number;
  names: Readonly<Record<string, string>>;
}

/** "What the trip really cost you": the home of a trip (concept C). */
export function ReportView({ report, myBalance, names }: ReportViewProps): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  const biggest = report.byCategory[0]?.amountPaise ?? 0;
  const everyone = Object.entries(report.groupShares).sort((a, b) => b[1] - a[1]);

  return (
    <View style={styles.root}>
      <View>
        <Text style={typography.subtitle}>What the trip really cost you</Text>
        <Text style={styles.hero} accessibilityRole="header">
          {formatRupees(report.realSpendPaise)}
        </Text>
      </View>

      <View style={styles.tiles}>
        <Tile label="Paid upfront" value={formatRupees(report.paidUpfrontPaise)} />
        <Tile label="Your shares" value={formatRupees(report.sharesPaise)} />
        <Tile label="Personal" value={formatRupees(report.personalPaise)} />
      </View>

      <BalancePill balance={myBalance} />

      <SectionTitle title="Where it went" />
      {report.byCategory.length === 0 ? (
        <Text style={typography.caption}>Your spending by category shows here.</Text>
      ) : (
        <View style={styles.bars}>
          {report.byCategory.map((c, i) => (
            <View key={c.category} style={styles.barRow}>
              <View style={styles.barLabels}>
                <Text style={styles.barName}>{CATEGORY_LABELS[c.category]}</Text>
                <Text style={typography.caption}>
                  {formatRupees(c.amountPaise)}
                  {SEP}
                  {percentOf(c.amountPaise, report.realSpendPaise)}%
                </Text>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.max(2, Math.round((c.amountPaise / biggest) * 100))}%`,
                      backgroundColor: palette.chart[i % palette.chart.length],
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}

      {everyone.length > 1 ? (
        <>
          <SectionTitle title="Everyone's share of the trip" />
          <Card>
            {everyone.map(([member, amount]) => (
              <View key={member} style={styles.shareRow}>
                <Text style={typography.body} numberOfLines={1}>
                  {names[member] ?? 'Former member'}
                </Text>
                <Text style={styles.shareAmount}>{formatRupees(amount)}</Text>
              </View>
            ))}
            <View style={[styles.shareRow, styles.totalRow]}>
              <Text style={typography.caption}>Trip total (shared)</Text>
              <Text style={styles.shareAmount}>{formatRupees(report.groupTotalPaise)}</Text>
            </View>
          </Card>
        </>
      ) : null}
    </View>
  );
}

function Tile({ label, value }: { label: string; value: string }): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

/** "You owe Rs 1,262.33" / "You get back ..." / "You're settled": words, never colour alone. */
export function BalancePill({ balance }: { balance: number }): ReactNode {
  const styles = useStyles(makeStyles);
  const owes = balance < 0;
  const text =
    balance === 0
      ? "You're all settled"
      : owes
        ? `You owe ${formatRupees(-balance)}`
        : `You get back ${formatRupees(balance)}`;
  return (
    <View style={[styles.pill, owes ? styles.pillOwe : styles.pillOwed]}>
      <Text style={[styles.pillText, owes ? styles.pillTextOwe : styles.pillTextOwed]}>{text}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      gap: spacing.md,
    },
    hero: {
      fontFamily: fonts.display,
      fontSize: typeScale.hero,
      color: c.text,
      letterSpacing: -0.5,
    },
    tiles: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    tile: {
      flex: 1,
      minWidth: 0,
      backgroundColor: c.cardRaised,
      borderRadius: radii.sm,
      padding: spacing.sm,
      gap: 2,
    },
    tileLabel: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    tileValue: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    pill: {
      alignSelf: 'flex-start',
      borderRadius: radii.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    pillOwe: { backgroundColor: c.oweSoft },
    pillOwed: { backgroundColor: c.owedSoft },
    pillText: { fontFamily: fonts.bodySemiBold, fontSize: typeScale.small },
    pillTextOwe: { color: c.owe },
    pillTextOwed: { color: c.owed },
    bars: {
      gap: spacing.md,
    },
    barRow: {
      gap: 6,
    },
    barLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    barName: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.text,
    },
    track: {
      height: 8,
      borderRadius: 4,
      backgroundColor: c.chartTrack,
      overflow: 'hidden',
    },
    fill: {
      height: 8,
      borderRadius: 4,
    },
    shareRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: 6,
    },
    totalRow: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      marginTop: spacing.xs,
      paddingTop: spacing.sm,
    },
    shareAmount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
  });
