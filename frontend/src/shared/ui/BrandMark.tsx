import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useStyles } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';

/** The SplitOuting wordmark: "Split" in text colour, "Outing" in the primary colour. */
export function BrandMark({ size = 32 }: { size?: number }): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <Text style={[styles.word, { fontSize: size }]} accessibilityRole="header">
      Split<Text style={styles.accent}>Outing</Text>
    </Text>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    word: {
      fontFamily: fonts.display,
      color: c.text,
      letterSpacing: -0.5,
    },
    accent: {
      color: c.primary,
    },
  });
