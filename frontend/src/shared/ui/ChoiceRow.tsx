import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

/** More than this scroll sideways instead of squeezing their names. */
const FIT_IN_ROW = 4;

interface Choice {
  readonly id: string;
  readonly label: string;
  /** A second, stronger line, e.g. an amount. */
  readonly detail?: string;
  readonly accessibilityLabel: string;
}

interface ChoiceRowProps {
  items: readonly Choice[];
  value: string;
  onPick: (id: string) => void;
  /** `solid` for a form's choice, `soft` where it sits next to other strong controls. */
  variant?: 'solid' | 'soft';
}

/** Pick one of a few in a single row. */
export function ChoiceRow({ items, value, onPick, variant = 'solid' }: ChoiceRowProps): ReactNode {
  const styles = useStyles(makeStyles);
  const scrolls = items.length > FIT_IN_ROW;
  const row = (
    <View style={styles.row} accessibilityRole="radiogroup">
      {items.map((item) => {
        const on = item.id === value;
        const text = on && (variant === 'solid' ? styles.textSolid : styles.textSoft);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={item.accessibilityLabel}
            onPress={() => onPick(item.id)}
            style={({ pressed }) => [
              styles.item,
              scrolls ? styles.itemWide : styles.itemFill,
              on && (variant === 'solid' ? styles.solid : styles.soft),
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.label, text]} numberOfLines={1}>
              {item.label}
            </Text>
            {item.detail ? (
              <Text style={[styles.detail, text]} numberOfLines={1}>
                {item.detail}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
  return scrolls ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
    >
      {row}
    </ScrollView>
  ) : (
    row
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    scroll: {
      flexGrow: 0,
      marginHorizontal: -spacing.md,
    },
    scrollContent: {
      paddingHorizontal: spacing.md,
    },
    row: {
      flexDirection: 'row',
      gap: 6,
    },
    item: {
      minHeight: TOUCH_TARGET,
      borderRadius: radii.sm,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.card,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      paddingVertical: 4,
    },
    itemFill: {
      flex: 1,
      minWidth: 0,
    },
    itemWide: {
      minWidth: 76,
      maxWidth: 140,
      paddingHorizontal: 12,
    },
    solid: {
      borderColor: c.primary,
      backgroundColor: c.primary,
    },
    soft: {
      borderColor: c.primary,
      backgroundColor: c.primarySoft,
    },
    pressed: {
      opacity: 0.7,
    },
    label: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    detail: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    textSolid: { color: c.onPrimary },
    textSoft: { color: c.primary },
  });
