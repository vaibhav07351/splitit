import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { personWords } from '@/shared/utils/person-words';
import type { TripInsights } from '@/features/report/utils/trip-insights';
import { formatRupeesRounded } from '@/shared/money/money';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

/** Facts worth a glance, two in a row; a fact with nothing to say is left out. */
export function InsightTiles({
  insights,
  person,
  names,
}: {
  insights: TripInsights;
  /** Whose side the report is from. */
  person: string;
  names: Readonly<Record<string, string>>;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const { isYou, name, possessive } = personWords(person, names);
  const { topPayer, biggest, skipped, perDay } = insights;
  const facts: { value: string; label: string }[] = [];
  if (perDay) {
    facts.push({
      value: `${formatRupeesRounded(perDay.amountPaise)} a day`,
      label: `${possessive} cost over ${perDay.days} days`,
    });
  }
  if (topPayer) {
    const payer = personWords(topPayer.member, names).name;
    facts.push({ value: `${topPayer.percent}%`, label: `of the money put in by ${payer}` });
  }
  if (biggest) {
    facts.push({
      value: formatRupeesRounded(biggest.amountPaise),
      label: `biggest bill: ${biggest.title}`,
    });
  }
  if (skipped) {
    facts.push({
      value: `${skipped.count} skipped`,
      label: `${formatRupeesRounded(skipped.amountPaise)} ${name} ${isYou ? "weren't" : "wasn't"} in`,
    });
  }
  return (
    <View style={styles.grid}>
      {facts.map((f) => (
        <View key={f.label} style={styles.tile}>
          <Text style={styles.value} numberOfLines={1}>
            {f.value}
          </Text>
          <Text style={styles.label} numberOfLines={2}>
            {f.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    tile: {
      flexGrow: 1,
      flexBasis: '47%',
      backgroundColor: c.card,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 12,
      paddingVertical: spacing.sm,
    },
    value: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    label: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      lineHeight: 16,
      color: c.textMuted,
    },
  });
