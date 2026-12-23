import { Platform, StyleSheet } from 'react-native';

import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

export interface DateFieldProps {
  label: string;
  /** The chosen day as YYYY-MM-DD, or null when none. */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Earliest day that can be picked (YYYY-MM-DD). */
  minimum?: string | null;
  placeholder?: string;
}

/** Looks like TextField: same box, border and height, so forms stay even. */
export const makeDateFieldStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: {
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.card,
      borderWidth: 1.5,
      borderColor: c.border,
      borderRadius: radii.md,
      paddingLeft: spacing.md,
      paddingRight: spacing.xs,
      minHeight: 52,
    },
    boxWeb: {
      paddingRight: spacing.md,
    },
    pressArea: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      justifyContent: 'center',
    },
    text: {
      flex: 1,
      minWidth: 0,
      color: c.text,
      fontFamily: fonts.body,
      fontSize: Platform.OS === 'web' ? typeScale.lead : typeScale.headline,
    },
    placeholder: {
      color: c.textFaint,
    },
    clear: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
