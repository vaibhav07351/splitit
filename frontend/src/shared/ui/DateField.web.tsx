import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { makeDateFieldStyles, type DateFieldProps } from '@/shared/ui/date-field-shared';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, typeScale } from '@/theme/tokens';

/**
 * Web: the browser's own date input, styled like TextField. The browser draws the calendar
 * button and handles clearing (its date dialog has Clear; on desktop, delete the parts), so
 * the date keeps the full width of a half-width field.
 */
export function DateField({ label, value, onChange, minimum = null }: DateFieldProps): ReactNode {
  const styles = useStyles(makeDateFieldStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  return (
    <View style={styles.wrap}>
      <Text style={typography.label}>{label}</Text>
      <View style={[styles.box, styles.boxWeb]}>
        <input
          type="date"
          aria-label={label}
          value={value ?? ''}
          min={minimum ?? undefined}
          onChange={(event) => onChange(event.target.value || null)}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 48,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: value ? palette.text : palette.textFaint,
            colorScheme: palette.isDark ? 'dark' : 'light',
            fontFamily: fonts.body,
            fontSize: typeScale.lead,
          }}
        />
      </View>
    </View>
  );
}
