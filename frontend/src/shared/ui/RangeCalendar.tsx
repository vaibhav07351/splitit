import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { addMonths, monthWeeks, tapDay, type DayRange } from '@/shared/utils/calendar';
import { formatFullDay, formatMonthYear, localDay } from '@/shared/utils/datetime';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Six rows always, so the sheet keeps its height from month to month. */
const ROWS = 6;

interface RangeCalendarProps {
  value: DayRange;
  onChange: (value: DayRange) => void;
}

/** A month grid where one tap sets the first day, the next the last, joined by a band. */
export function RangeCalendar({ value, onChange }: RangeCalendarProps): ReactNode {
  const styles = useStyles(makeStyles);
  const today = localDay(new Date().toISOString());
  const [month, setMonth] = useState((value.start ?? value.end ?? today).slice(0, 7));

  return (
    <View>
      <View style={styles.head}>
        <Arrow
          icon="play-back"
          label="Previous year"
          onPress={() => setMonth(addMonths(month, -12))}
        />
        <Arrow
          icon="chevron-back"
          label="Previous month"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <Text style={styles.month} accessibilityRole="header" accessibilityLiveRegion="polite">
          {formatMonthYear(month)}
        </Text>
        <Arrow
          icon="chevron-forward"
          label="Next month"
          onPress={() => setMonth(addMonths(month, 1))}
        />
        <Arrow
          icon="play-forward"
          label="Next year"
          onPress={() => setMonth(addMonths(month, 12))}
        />
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        {monthWeeks(month).map((week, w) => (
          <View key={`${month}-${w}`} style={styles.week}>
            {week.map((day, i) =>
              day ? (
                <Day
                  key={day}
                  day={day}
                  value={value}
                  today={day === today}
                  onPress={() => onChange(tapDay(value, day))}
                />
              ) : (
                <View key={`blank-${i}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function Day({
  day,
  value: { start, end },
  today,
  onPress,
}: {
  day: string;
  value: DayRange;
  today: boolean;
  onPress: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const first = day === start;
  const last = day === end;
  const inside = start !== null && end !== null && day >= start && day <= end;
  const edge = first || last;
  const place = first && last ? ', the only day' : first ? ', first day' : last ? ', last day' : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatFullDay(day)}${place}`}
      accessibilityState={{ selected: edge || inside }}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
    >
      {inside && !(first && last) ? (
        <View style={[styles.band, first && styles.bandFirst, last && styles.bandLast]} />
      ) : null}
      <View style={[styles.circle, today && styles.today, edge && styles.edge]}>
        <Text style={[styles.day, inside && styles.dayInside, edge && styles.dayEdge]}>
          {Number(day.slice(8))}
        </Text>
      </View>
    </Pressable>
  );
}

function Arrow({
  icon,
  label,
  onPress,
}: {
  icon: 'play-back' | 'chevron-back' | 'chevron-forward' | 'play-forward';
  label: string;
  onPress: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const year = icon.startsWith('play');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
    >
      <Ionicons
        name={icon}
        size={year ? 14 : 20}
        color={year ? palette.textFaint : palette.primary}
      />
    </Pressable>
  );
}

const CELL = 44;
const CIRCLE = 38;

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    head: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    arrow: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
    month: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
    },
    grid: {
      minHeight: CELL * ROWS,
    },
    week: {
      flexDirection: 'row',
    },
    weekday: {
      flex: 1,
      textAlign: 'center',
      paddingVertical: 6,
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    cell: {
      flex: 1,
      height: CELL,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.6,
    },
    // The line between the two days: it stops at the middle of the first and last day.
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      height: CIRCLE,
      backgroundColor: c.primarySoft,
    },
    bandFirst: { left: '50%' },
    bandLast: { right: '50%' },
    circle: {
      width: CIRCLE,
      height: CIRCLE,
      borderRadius: CIRCLE / 2,
      borderWidth: 1.5,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    today: { borderColor: c.borderStrong },
    edge: { backgroundColor: c.primary },
    day: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    dayInside: { color: c.primary },
    dayEdge: {
      fontFamily: fonts.bodyBold,
      color: c.onPrimary,
    },
  });
