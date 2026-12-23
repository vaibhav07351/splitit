import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePendingCount } from '@/features/expenses/hooks/use-trip';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

/**
 * A slim line while changes made on this phone have not reached the server yet. `insetTop`
 * pads it below the status bar when it is the topmost line (no update banner above it).
 */
export function SyncBanner({
  uid,
  insetTop,
}: {
  uid: string | null;
  insetTop: boolean;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const palette = usePalette();
  const { waiting, parked } = usePendingCount(uid);
  if (waiting === 0 && parked === 0) {
    return null;
  }
  const text =
    parked > 0
      ? `${parked} ${parked === 1 ? 'change needs' : 'changes need'} your decision (open the trip)`
      : `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting to sync`;
  return (
    <View
      style={[styles.bar, insetTop && { paddingTop: 6 + insets.top }]}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
    >
      <Ionicons
        name={parked > 0 ? 'alert-circle-outline' : 'cloud-upload-outline'}
        size={14}
        color={palette.textMuted}
      />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: c.cardRaised,
    },
    text: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
  });
