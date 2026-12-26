import type { ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, Text, type TextInputProps } from 'react-native';

import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  /** A button beside the box. Pass it here, not in a row around the field, so it lines up. */
  action?: ReactNode;
}

export function TextField({ label, hint, error, action, style, ...rest }: FieldProps): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  return (
    <View style={styles.wrap}>
      <Text style={typography.label}>{label}</Text>
      <View style={styles.row}>
        <TextInput
          placeholderTextColor={palette.textFaint}
          style={[styles.input, error ? styles.inputError : null, style]}
          {...rest}
        />
        {action}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: {
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    row: {
      flexDirection: 'row',
      // The action takes the height of the box.
      alignItems: 'stretch',
      gap: spacing.sm,
    },
    input: {
      flex: 1,
      minWidth: 0,
      backgroundColor: c.card,
      borderWidth: 1.5,
      borderColor: c.border,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 14,
      color: c.text,
      // 16px on web avoids mobile Safari auto-zoom on focus.
      fontSize: Platform.OS === 'web' ? typeScale.lead : typeScale.headline,
      fontFamily: fonts.body,
      minHeight: 52,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
    },
    inputError: {
      borderColor: c.danger,
    },
    hint: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
      lineHeight: 18,
    },
    error: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.small,
      color: c.danger,
    },
  });
