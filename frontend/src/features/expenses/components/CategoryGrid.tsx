import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_LABELS, type Category } from '@/features/expenses/types/expense';
import { CATEGORY_DISPLAY } from '@/features/expenses/utils/category-display';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, typeScale, type Palette } from '@/theme/tokens';

interface CategoryGridProps {
  order: readonly Category[];
  selected: readonly Category[];
  onPress: (category: Category) => void;
  /** Shows each selected tile's place (1, 2, 3...) instead of only marking it. */
  numbered?: boolean;
}

/** Every category as a small icon tile, five in a row, all visible at once. */
export function CategoryGrid({
  order,
  selected,
  onPress,
  numbered = false,
}: CategoryGridProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  return (
    <View style={styles.grid}>
      {order.map((c) => {
        const place = selected.indexOf(c);
        const on = place >= 0;
        return (
          <View key={c} style={styles.cell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                numbered && on ? `${CATEGORY_LABELS[c]}, place ${place + 1}` : CATEGORY_LABELS[c]
              }
              accessibilityState={{ selected: on }}
              onPress={() => onPress(c)}
              style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons
                name={CATEGORY_DISPLAY[c].icon}
                size={21}
                color={on ? palette.primary : palette.textMuted}
              />
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
                {CATEGORY_DISPLAY[c].short}
              </Text>
              {numbered && on ? <Text style={styles.badge}>{place + 1}</Text> : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      margin: -3,
    },
    cell: {
      width: '20%',
      padding: 3,
    },
    tile: {
      height: 56,
      borderRadius: radii.sm,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.card,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    tileOn: {
      borderColor: c.primary,
      backgroundColor: c.primarySoft,
    },
    pressed: {
      opacity: 0.7,
    },
    label: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.label,
      color: c.text,
    },
    labelOn: {
      color: c.primary,
    },
    badge: {
      position: 'absolute',
      top: 4,
      right: 6,
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.label,
      color: c.primary,
    },
  });
