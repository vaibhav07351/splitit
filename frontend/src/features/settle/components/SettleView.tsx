import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CoverSummary } from '@/features/cover/components/CoverSummary';
import type { SettleUp } from '@/features/report/utils/trip-report';
import { formatRupees } from '@/shared/money/money';
import type { Cover, Transfer } from '@/shared/money/ledger';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

interface SettleViewProps {
  settle: SettleUp;
  covers: readonly Cover[];
  me: string;
  names: Readonly<Record<string, string>>;
  onMarkPaid: (transfer: Transfer) => void;
  onCover: () => void;
}

/** The fewest payments that clear the trip, and where each person stands. */
export function SettleView({
  settle,
  covers,
  me,
  names,
  onMarkPaid,
  onCover,
}: SettleViewProps): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const name = (id: string) => names[id] ?? 'Former member';
  const mine = settle.plan.filter((t) => t.from === me || t.to === me);
  const others = settle.plan.filter((t) => t.from !== me && t.to !== me);

  if (settle.plan.length === 0) {
    return (
      <View style={styles.root}>
        <EmptyState
          icon="checkmark-done-outline"
          title="Everyone is settled"
          message="Nobody owes anybody on this trip right now."
        />
        <CoverSummary covers={covers} names={names} onPress={onCover} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Text style={typography.subtitle}>
        {settle.plan.length === 1
          ? 'One payment clears the whole trip.'
          : `${settle.plan.length} payments clear the whole trip.`}
      </Text>

      {mine.map((t) => (
        <Card key={`${t.from}-${t.to}`} tone="highlight">
          <View style={styles.transfer}>
            <Text style={styles.transferText}>
              {t.from === me ? `You pay ${name(t.to)}` : `${name(t.from)} pays you`}
            </Text>
            <Text style={styles.transferAmount}>{formatRupees(t.amount)}</Text>
          </View>
          <Button
            label={t.from === me ? "I've paid this" : "I've received this"}
            size="sm"
            icon="checkmark"
            onPress={() => onMarkPaid(t)}
          />
          <Text style={[typography.caption, styles.note]}>
            Pay in your UPI app first. Marking it here only records that it happened.
          </Text>
        </Card>
      ))}

      {others.length > 0 ? (
        <>
          <SectionTitle title="Between the others" />
          {others.map((t) => (
            <View key={`${t.from}-${t.to}`} style={styles.row}>
              <Text style={typography.body}>
                {name(t.from)} pays {name(t.to)}
              </Text>
              <Text style={styles.rowAmount}>{formatRupees(t.amount)}</Text>
            </View>
          ))}
        </>
      ) : null}

      <SectionTitle title="Where everyone stands" />
      {Object.entries(settle.balances)
        .filter(([, b]) => b !== 0)
        .sort((a, b) => a[1] - b[1])
        .map(([member, b]) => (
          <View key={member} style={styles.row}>
            <Text style={typography.body}>{name(member)}</Text>
            <Text style={styles.rowAmount}>
              {member === me
                ? b < 0
                  ? `owe ${formatRupees(-b)}`
                  : `get back ${formatRupees(b)}`
                : b < 0
                  ? `owes ${formatRupees(-b)}`
                  : `gets back ${formatRupees(b)}`}
            </Text>
          </View>
        ))}
      <CoverSummary covers={covers} names={names} onPress={onCover} />
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      gap: spacing.md,
    },
    transfer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: spacing.md,
      marginBottom: spacing.sm,
    },
    transferText: {
      flex: 1,
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
    },
    transferAmount: {
      fontFamily: fonts.display,
      fontSize: typeScale.title2,
      color: c.text,
    },
    note: {
      marginTop: spacing.sm,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    rowAmount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
  });
