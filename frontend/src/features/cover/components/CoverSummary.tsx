import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { payersOf } from '@/features/cover/utils/cover-draft';
import type { Cover } from '@/shared/money/ledger';
import { joinNames } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

interface CoverSummaryProps {
  covers: readonly Cover[];
  names: Readonly<Record<string, string>>;
  onPress: () => void;
}

/** "You and Nitin are paying for Chhoti", or the way in when nobody is covered. */
export function CoverSummary({ covers, names, onPress }: CoverSummaryProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const lines = covers.map((c) => {
    const who = payersOf(c, Object.keys(names)).map((id) => names[id] ?? 'A former member');
    // "You" first reads naturally: "You and Nitin are paying for Chhoti".
    who.sort((a, b) => Number(b === 'You') - Number(a === 'You'));
    const are = who.length === 1 && who[0] !== 'You' ? 'is' : 'are';
    const friend = names[c.member] ?? 'a former member';
    return `${joinNames(who)} ${are} paying for ${friend === 'You' ? 'you' : friend}`;
  });
  const text = lines.length > 0 ? lines : ["Someone isn't paying? Cover them"];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Ionicons name="people-outline" size={18} color={palette.primary} />
      <View style={styles.lines}>
        {text.map((line) => (
          <Text key={line} style={styles.text}>
            {line}
          </Text>
        ))}
      </View>
      {lines.length > 0 ? <Text style={styles.change}>Change</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={palette.primary} />
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: TOUCH_TARGET,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radii.xs,
      backgroundColor: c.cardHighlight,
    },
    pressed: {
      opacity: 0.7,
    },
    lines: {
      flex: 1,
      minWidth: 0,
    },
    text: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.text,
    },
    change: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.primary,
    },
  });
