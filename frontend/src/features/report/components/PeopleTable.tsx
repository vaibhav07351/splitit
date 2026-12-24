import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { PersonTotals } from '@/features/report/utils/trip-report';
import { formatRupeesRounded, RUPEE } from '@/shared/money/money';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

interface PeopleTableProps {
  people: readonly PersonTotals[];
  balances: Readonly<Record<string, number>>;
  names: Readonly<Record<string, string>>;
}

/** Paid, share, covering and where each person stands now, in whole rupees. */
export function PeopleTable({ people, balances, names }: PeopleTableProps): ReactNode {
  const styles = useStyles(makeStyles);
  const anyCover = people.some((p) => p.coveringPaise > 0);
  return (
    <View>
      <View style={styles.row}>
        <Text style={[styles.head, styles.name]}>In {RUPEE}</Text>
        <Text style={[styles.head, styles.cell]}>Paid</Text>
        <Text style={[styles.head, styles.cell]}>Share</Text>
        {anyCover ? <Text style={[styles.head, styles.cell]}>Covering</Text> : null}
        <Text style={[styles.head, styles.now]}>Now</Text>
      </View>
      {people.map((p) => {
        const balance = balances[p.member] ?? 0;
        const you = names[p.member] === 'You';
        return (
          <View key={p.member} style={[styles.row, styles.line]}>
            <Text style={[styles.text, styles.name, styles.strong]} numberOfLines={1}>
              {names[p.member] ?? 'Former member'}
            </Text>
            <Text style={[styles.text, styles.cell]}>{whole(p.paidPaise)}</Text>
            <Text style={[styles.text, styles.cell]}>{whole(p.sharePaise)}</Text>
            {anyCover ? (
              <Text style={[styles.text, styles.cell, styles.muted]}>{covering(p)}</Text>
            ) : null}
            <Text
              style={[
                styles.text,
                styles.now,
                styles.strong,
                balance < 0 ? styles.owe : balance > 0 ? styles.owed : styles.muted,
              ]}
            >
              {balance === 0
                ? 'settled'
                : `${balance < 0 ? (you ? 'owe' : 'owes') : you ? 'get' : 'gets'} ${whole(Math.abs(balance))}`}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const whole = (paise: number): string => formatRupeesRounded(paise).replace(RUPEE, '');

function covering(p: PersonTotals): string {
  if (p.coveredPaise > 0) {
    return p.coveredPaise >= p.sharePaise ? 'covered' : `-${whole(p.coveredPaise)}`;
  }
  return p.coveringPaise > 0 ? `+${whole(p.coveringPaise)}` : '';
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 32,
    },
    line: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    head: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    name: {
      flex: 1.25,
      minWidth: 0,
    },
    cell: {
      flex: 1,
      minWidth: 0,
      textAlign: 'right',
    },
    now: {
      flex: 1.45,
      minWidth: 0,
      textAlign: 'right',
    },
    text: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.text,
    },
    strong: {
      fontFamily: fonts.bodySemiBold,
    },
    muted: { color: c.textMuted },
    owe: { color: c.owe },
    owed: { color: c.owed },
  });
