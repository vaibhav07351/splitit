import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/shared/ui/BottomSheet';
import { Button } from '@/shared/ui/Button';
import { makeDateFieldStyles } from '@/shared/ui/date-field-shared';
import { RangeCalendar } from '@/shared/ui/RangeCalendar';
import { rangeLength, type DayRange } from '@/shared/utils/calendar';
import { formatDateRange, formatDay } from '@/shared/utils/datetime';
import { plural, SEP } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

const EMPTY: DayRange = { start: null, end: null };

interface DateRangeFieldProps {
  /** Heads the calendar, and names the field for screen readers. */
  title: string;
  value: DayRange;
  onChange: (value: DayRange) => void;
}

/** First and last day in one field, picked on one calendar. Both are optional. */
export function DateRangeField({ title, value, onChange }: DateRangeFieldProps): ReactNode {
  const styles = useStyles(makeDateFieldStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const text = describe(value);

  return (
    <View style={styles.wrap}>
      <View style={styles.box}>
        <Ionicons name="calendar-outline" size={18} color={palette.textMuted} />
        <Pressable
          style={styles.pressArea}
          onPress={() => {
            Keyboard.dismiss();
            setOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${text ?? 'not set'}`}
          accessibilityHint="Opens a calendar"
        >
          <Text style={[styles.text, layout.text, text ? null : styles.placeholder]}>
            {text ?? 'Pick the first and last day'}
          </Text>
        </Pressable>
        {text ? (
          <Pressable
            style={styles.clear}
            onPress={() => onChange(EMPTY)}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${title.toLowerCase()}`}
          >
            <Ionicons name="close-circle" size={18} color={palette.textFaint} />
          </Pressable>
        ) : null}
      </View>
      <BottomSheet visible={open} title={title} onClose={() => setOpen(false)}>
        <Text style={typography.subtitle} accessibilityLiveRegion="polite">
          {value.start && !value.end
            ? `From ${formatDay(value.start)}. Now tap the last day.`
            : (text ?? 'Tap the first day.')}
        </Text>
        <RangeCalendar value={value} onChange={onChange} />
        <Button label="Done" onPress={() => setOpen(false)} />
      </BottomSheet>
    </View>
  );
}

/** "19 to 22 Dec 2026 - 4 days", "From 19 Dec 2026", or null when nothing is picked. */
function describe(value: DayRange): string | null {
  const last = value.end ?? value.start;
  if (!last) {
    return null;
  }
  const dates = `${formatDateRange(value.start, value.end)} ${last.slice(0, 4)}`;
  const days = rangeLength(value);
  return value.start && value.end ? `${dates}${SEP}${plural(days, 'day')}` : dates;
}

const layout = StyleSheet.create({
  // Inside a column, unlike DateField's text on the web.
  text: {
    flex: 0,
    marginRight: spacing.xs,
  },
});
