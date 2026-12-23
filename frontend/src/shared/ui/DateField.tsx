import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { makeDateFieldStyles, type DateFieldProps } from '@/shared/ui/date-field-shared';
import { dayToDate, formatFullDay, localDay } from '@/shared/utils/datetime';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { makeTypography } from '@/theme/tokens';

/**
 * A day picked from the phone's own calendar: Android's date dialog, iOS's inline calendar.
 * The web build uses DateField.web.tsx.
 */
export function DateField({
  label,
  value,
  onChange,
  minimum = null,
  placeholder = 'Pick a day',
}: DateFieldProps): ReactNode {
  const styles = useStyles(makeDateFieldStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  const [iosOpen, setIosOpen] = useState(false);
  const minimumDate = minimum ? (dayToDate(minimum) ?? undefined) : undefined;
  const shown = (value ? dayToDate(value) : null) ?? minimumDate ?? new Date();

  function pick(date: Date | undefined): void {
    if (date) {
      onChange(localDay(date.toISOString()));
    }
  }

  function open(): void {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: shown,
        mode: 'date',
        minimumDate,
        onChange: (event, date) => {
          if (event.type === 'set') {
            pick(date);
          }
        },
      });
      return;
    }
    setIosOpen((isOpen) => !isOpen);
  }

  return (
    <View style={styles.wrap}>
      <Text style={typography.label}>{label}</Text>
      <View style={styles.box}>
        <Ionicons name="calendar-outline" size={18} color={palette.textMuted} />
        <Pressable
          style={styles.pressArea}
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? formatFullDay(value) : 'not set'}`}
          accessibilityHint="Opens a calendar"
        >
          <Text style={[styles.text, value ? null : styles.placeholder]} numberOfLines={1}>
            {value ? formatFullDay(value) : placeholder}
          </Text>
        </Pressable>
        {value ? (
          <Pressable
            style={styles.clear}
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
          >
            <Ionicons name="close-circle" size={18} color={palette.textFaint} />
          </Pressable>
        ) : null}
      </View>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={shown}
          mode="date"
          display="inline"
          minimumDate={minimumDate}
          onChange={(_event, date) => {
            pick(date);
            setIosOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
