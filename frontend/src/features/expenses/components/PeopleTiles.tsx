import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useLayout } from '@/shared/hooks/use-layout';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

export interface PersonTile {
  readonly id: string;
  readonly name: string;
  readonly on: boolean;
  /** Under the name: their amount, or why there is none. */
  readonly detail: string;
}

interface PeopleTilesProps {
  people: readonly PersonTile[];
  onToggle: (id: string) => void;
  /** Lower tiles without the initial, for places where people are a detail. */
  compact?: boolean;
  /** Typed amounts: tiles that are on show a field instead of `detail`. */
  typed?: { readonly value: (id: string) => string; readonly onChange: IdText };
}

type IdText = (id: string, text: string) => void;

const PER_ROW = 4;
/** Beyond two rows the tiles scroll on their own, so the rest of the screen stays put. */
const MAX_STILL = PER_ROW * 2;

/** People as tap-to-pick tiles, each with their amount as big as fits. */
export function PeopleTiles({
  people,
  onToggle,
  compact = false,
  typed,
}: PeopleTilesProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const { width } = useLayout();
  const perRow = Math.min(PER_ROW, Math.max(2, people.length));
  const low = compact || people.length > PER_ROW;
  const room = (width - spacing.md * 2) / perRow - (compact ? 24 : 18);

  const tiles = (
    <View style={styles.grid}>
      {people.map((p) => (
        <View key={p.id} style={[styles.cell, { width: `${100 / perRow}%` }]}>
          <View style={[styles.tile, low && styles.tileLow, p.on && styles.tileOn]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: p.on }}
              accessibilityLabel={`${p.name}, ${p.detail}`}
              onPress={() => onToggle(p.id)}
              style={({ pressed }) => [styles.press, pressed && styles.pressed]}
            >
              {low || (typed && p.on) ? null : (
                <View style={[styles.face, p.on && styles.faceOn]}>
                  <Text style={[styles.initial, p.on && styles.initialOn]}>
                    {p.name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <Text style={[styles.name, p.on && styles.nameOn]} numberOfLines={1}>
                {p.name}
              </Text>
              {typed && p.on ? null : (
                <Text
                  style={
                    p.on ? [styles.amount, { fontSize: fitted(p.detail, room) }] : styles.detail
                  }
                  numberOfLines={1}
                >
                  {p.detail}
                </Text>
              )}
            </Pressable>
            {typed && p.on ? (
              <TextInput
                accessibilityLabel={`Amount for ${p.name}`}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={palette.textFaint}
                value={typed.value(p.id)}
                onChangeText={(text) => typed.onChange(p.id, text)}
                style={styles.input}
              />
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
  return people.length > MAX_STILL ? (
    <ScrollView style={styles.scroll} nestedScrollEnabled>
      {tiles}
    </ScrollView>
  ) : (
    tiles
  );
}

/** The biggest size at which an amount still fits on one line (a digit is ~0.6 of its size). */
function fitted(text: string, room: number): number {
  const size = Math.floor(room / (text.length * 0.6));
  return Math.max(typeScale.label, Math.min(typeScale.title1, size));
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    scroll: {
      maxHeight: 150,
      margin: -3,
      padding: 3,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      margin: -3,
    },
    cell: {
      padding: 3,
    },
    tile: {
      height: 108,
      borderRadius: radii.md,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.card,
      overflow: 'hidden',
    },
    tileLow: {
      height: 62,
      borderRadius: radii.sm,
    },
    tileOn: {
      borderColor: c.primary,
      backgroundColor: c.primarySoft,
    },
    press: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 4,
    },
    pressed: {
      opacity: 0.6,
    },
    face: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: c.cardRaised,
      alignItems: 'center',
      justifyContent: 'center',
    },
    faceOn: {
      backgroundColor: c.primary,
    },
    initial: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.lead,
      color: c.textMuted,
    },
    initialOn: {
      color: c.onPrimary,
    },
    name: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    nameOn: {
      color: c.text,
    },
    detail: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textFaint,
    },
    amount: {
      fontFamily: fonts.display,
      color: c.primary,
    },
    input: {
      height: 44,
      textAlign: 'center',
      borderTopWidth: 1,
      borderTopColor: c.border,
      fontFamily: fonts.display,
      fontSize: typeScale.lead,
      color: c.text,
      paddingHorizontal: 4,
      paddingVertical: 0,
      minWidth: 0,
      width: '100%',
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
    },
  });
