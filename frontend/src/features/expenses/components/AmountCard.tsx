import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { MAX_TITLE } from '@/features/expenses/utils/expense-form';
import { RUPEE } from '@/shared/money/money';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface AmountCardProps {
  amountText: string;
  title: string;
  onAmount: (text: string) => void;
  onTitle: (text: string) => void;
}

/** The two things to type, side by side: a big amount and an optional name. */
export function AmountCard({ amountText, title, onAmount, onTitle }: AmountCardProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  return (
    <View style={styles.card}>
      <Text style={styles.rupee}>{RUPEE}</Text>
      <TextInput
        accessibilityLabel="Amount in rupees"
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={palette.textFaint}
        value={amountText}
        onChangeText={onAmount}
        style={[styles.amount, amountText.length > 6 && styles.amountLong]}
      />
      <View style={styles.divider} />
      <TextInput
        accessibilityLabel="Name, optional"
        placeholder="Name (optional)"
        placeholderTextColor={palette.textFaint}
        value={title}
        maxLength={MAX_TITLE}
        onChangeText={onTitle}
        returnKeyType="done"
        style={styles.title}
      />
    </View>
  );
}

const plainInput = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {};

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: radii.md,
      borderWidth: 1.5,
      borderColor: c.border,
      paddingLeft: spacing.md,
      height: 60,
    },
    rupee: {
      fontFamily: fonts.displayMedium,
      fontSize: typeScale.title1,
      color: c.textMuted,
      marginRight: 6,
    },
    amount: {
      flex: 1,
      minWidth: 0,
      height: '100%',
      paddingVertical: 0,
      fontFamily: fonts.display,
      fontSize: 34,
      color: c.text,
      ...plainInput,
    },
    amountLong: {
      fontSize: typeScale.display,
    },
    divider: {
      width: 1,
      height: 32,
      backgroundColor: c.border,
    },
    title: {
      flex: 1.2,
      minWidth: 0,
      height: '100%',
      paddingVertical: 0,
      paddingHorizontal: spacing.md - 4,
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.lead,
      color: c.text,
      ...plainInput,
    },
  });
