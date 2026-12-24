import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CoverSummary } from '@/features/cover/components/CoverSummary';
import { InsightTiles } from '@/features/report/components/InsightTiles';
import { PeopleTable } from '@/features/report/components/PeopleTable';
import { WhereItWent } from '@/features/report/components/WhereItWent';
import { balanceLine } from '@/features/report/utils/balance-line';
import type { TripInsights } from '@/features/report/utils/trip-insights';
import type { PersonTotals, SettleUp, TripReport } from '@/features/report/utils/trip-report';
import type { Cover } from '@/shared/money/ledger';
import { formatRupees } from '@/shared/money/money';
import { Card } from '@/shared/ui/Card';
import { personWords } from '@/shared/utils/person-words';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface ReportViewProps {
  /** The trip from `person`'s side. */
  report: TripReport;
  insights: TripInsights;
  settle: SettleUp;
  covers: readonly Cover[];
  person: string;
  /** Everyone's totals, you first whoever is shown. */
  people: readonly PersonTotals[];
  names: Readonly<Record<string, string>>;
  onSettle: () => void;
  onCover: () => void;
}

/** The trip at a glance: what it cost one person and the group, where it went, and who stands where. */
export function ReportView({
  report,
  insights,
  settle,
  covers,
  person,
  people,
  names,
  onSettle,
  onCover,
}: ReportViewProps): ReactNode {
  const styles = useStyles(makeStyles);
  const { isYou, name } = personWords(person, names);
  return (
    <View style={styles.root}>
      <Card style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={styles.mine}>
            <Text style={styles.label} numberOfLines={1}>
              The trip cost {name}
            </Text>
            <Text
              style={styles.cost}
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatRupees(report.realSpendPaise)}
            </Text>
          </View>
          <View style={styles.group}>
            <Text style={styles.label}>Group spent</Text>
            <Text style={styles.total} numberOfLines={1}>
              {formatRupees(report.groupTotalPaise)}
            </Text>
          </View>
        </View>
        <CostParts report={report} person={person} names={names} />
        {isYou ? null : (
          <Text style={styles.parts}>Expenses {name} keeps private aren't in here.</Text>
        )}
        <Balance settle={settle} person={person} names={names} onPress={onSettle} />
      </Card>
      <WhereItWent report={report} person={person} names={names} />
      <Card style={styles.people}>
        <PeopleTable people={people} balances={settle.balances} names={names} />
        <CoverSummary covers={covers} names={names} onPress={onCover} />
      </Card>
      <InsightTiles insights={insights} person={person} names={names} />
    </View>
  );
}

/** "Your share Rs 7,125.41 + for Chhoti Rs 3,504.38", only when there is more than one part. */
function CostParts({
  report,
  person,
  names,
}: Pick<ReportViewProps, 'report' | 'person' | 'names'>): ReactNode {
  const styles = useStyles(makeStyles);
  const { isYou, possessive } = personWords(person, names);
  const parts = [
    { sign: '+', label: `${possessive} share`, amount: report.sharesPaise },
    { sign: '+', label: 'just yours', amount: report.personalPaise },
    ...report.covering.map((c) => ({
      sign: '+',
      label: `for ${personWords(c.member, names).name}`,
      amount: c.amountPaise,
    })),
    { sign: '-', label: isYou ? 'paid for you' : 'paid for them', amount: report.coveredPaise },
  ].filter((p) => p.amount > 0);
  if (parts.length < 2) {
    return null;
  }
  const text = parts
    .map((p, i) => `${i === 0 ? '' : `${p.sign} `}${p.label} ${formatRupees(p.amount)}`)
    .join(' ');
  return <Text style={styles.parts}>{text.charAt(0).toUpperCase() + text.slice(1)}</Text>;
}

/** "You owe Nitin Rs 2,964.79": words, never colour alone. Opens Settle. */
function Balance({
  settle,
  person,
  names,
  onPress,
}: Pick<ReportViewProps, 'settle' | 'person' | 'names'> & { onPress: () => void }): ReactNode {
  const styles = useStyles(makeStyles);
  const { text, tone } = balanceLine(settle, person, names);
  const colour = tone === 'owe' ? styles.oweText : styles.owedText;
  if (!settle.balances[person]) {
    return (
      <View style={[styles.balance, styles.owed]}>
        <Text style={[styles.balanceText, colour]}>{text}</Text>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text}. Open Settle`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.balance,
        tone === 'owe' ? styles.owe : styles.owed,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.balanceText, colour]}>{text}</Text>
      <Text style={[styles.settle, colour]}>Settle</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      gap: 10,
    },
    hero: {
      paddingVertical: 12,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.md,
    },
    mine: {
      flex: 1,
      minWidth: 0,
    },
    group: {
      alignItems: 'flex-end',
    },
    label: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    cost: {
      fontFamily: fonts.display,
      fontSize: typeScale.displayLarge,
      lineHeight: 36,
      color: c.text,
    },
    total: {
      fontFamily: fonts.displayMedium,
      fontSize: typeScale.title2,
      lineHeight: 34,
      color: c.text,
    },
    parts: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      lineHeight: 18,
      color: c.textMuted,
    },
    balance: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderRadius: radii.xs,
      paddingHorizontal: 12,
      minHeight: 40,
    },
    owe: { backgroundColor: c.oweSoft },
    owed: { backgroundColor: c.owedSoft },
    oweText: { color: c.owe },
    owedText: { color: c.owed },
    balanceText: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
    },
    settle: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      textDecorationLine: 'underline',
    },
    pressed: {
      opacity: 0.7,
    },
    people: {
      paddingVertical: 12,
    },
  });
