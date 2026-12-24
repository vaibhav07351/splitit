import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/shared/ui/BottomSheet';
import { Chip } from '@/shared/ui/Chip';
import { DateField } from '@/shared/ui/DateField';
import { notify } from '@/shared/ui/notify';
import { formatDay, localDay, moveToDay } from '@/shared/utils/datetime';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The expense's day in the screen header ("Today"); tap it for a bill from another day. */
export function ExpenseDateButton({
  spentAt,
  onChange,
}: {
  spentAt: string;
  onChange: (spentAt: string) => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const today = localDay(new Date().toISOString());
  const yesterday = localDay(new Date(Date.now() - DAY_MS).toISOString());
  const day = localDay(spentAt);
  const label = day === today ? 'Today' : day === yesterday ? 'Yesterday' : formatDay(spentAt);

  function pick(next: string | null): void {
    if (!next) {
      return;
    }
    if (next > today) {
      notify.info('That day is still ahead', 'Pick today or an earlier day.');
      return;
    }
    onChange(moveToDay(spentAt, next));
    setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Date: ${label}. Change it`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Ionicons name="calendar-outline" size={18} color={palette.primary} />
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      <BottomSheet visible={open} title="When was it?" onClose={() => setOpen(false)}>
        <View style={styles.quick}>
          <Chip label="Today" selected={day === today} onPress={() => pick(today)} />
          <Chip label="Yesterday" selected={day === yesterday} onPress={() => pick(yesterday)} />
        </View>
        <DateField label="Another day" value={day} onChange={pick} />
      </BottomSheet>
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: TOUCH_TARGET,
      paddingHorizontal: spacing.md,
    },
    pressed: {
      opacity: 0.6,
    },
    label: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.primary,
    },
    quick: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
  });
