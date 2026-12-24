import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { CATEGORY_LABELS } from '@/features/expenses/types/expense';
import type { TripCard, YearSection } from '@/features/home/utils/trips-by-year';
import { formatRupeesRounded } from '@/shared/money/money';
import { joinNames, plural, SEP } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, TOUCH_TARGET, typeScale, type Palette } from '@/theme/tokens';

interface TripTimelineProps {
  years: readonly YearSection[];
  showAmounts: boolean;
  /** The trip whose details are unfolded, if any. */
  openId: string | null;
  onToggle: (id: string) => void;
  onOpenTrip: (id: string) => void;
}

/** Every trip down one line by date, newest first. Tapping one unfolds its details. */
export function TripTimeline({
  years,
  showAmounts,
  openId,
  onToggle,
  onOpenTrip,
}: TripTimelineProps): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <View>
      {years.map((y) => (
        <View key={y.year}>
          <View style={styles.row}>
            <View style={styles.when} />
            <Rail dot={styles.yearDot} />
            <View style={styles.yearHead}>
              <Text style={styles.year} accessibilityRole="header">
                {y.year}
              </Text>
              <Text style={styles.meta}>
                {plural(y.tripCount, 'trip')}
                {showAmounts ? `${SEP}${formatRupeesRounded(y.totalPaise)}` : ''}
              </Text>
            </View>
          </View>
          {y.trips.map((t) => (
            <View key={t.id} style={styles.row}>
              <View style={styles.when}>
                {t.day === null ? null : <Text style={styles.day}>{t.day}</Text>}
                <Text style={styles.month}>{t.month}</Text>
              </View>
              <Rail dot={styles.tripDot} />
              <TripItem
                trip={t}
                showAmounts={showAmounts}
                open={t.id === openId}
                onToggle={() => onToggle(t.id)}
                onOpenTrip={() => onOpenTrip(t.id)}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** The line, with a dot for this row. */
function Rail({ dot }: { dot: StyleProp<ViewStyle> }): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.rail}>
      <View style={styles.line} />
      <View style={dot} />
    </View>
  );
}

function TripItem({
  trip,
  showAmounts,
  open,
  onToggle,
  onOpenTrip,
}: {
  trip: TripCard;
  showAmounts: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenTrip: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const meta = metaLine(trip);
  const amount = showAmounts && trip.hasExpenses ? formatRupeesRounded(trip.spentPaise) : null;
  return (
    <View style={[styles.card, open && styles.cardOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[trip.name, trip.dates, meta, amount && `cost you ${amount}`]
          .filter(Boolean)
          .join(', ')}
        onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <View style={styles.headText}>
          <Text style={styles.name} numberOfLines={open ? 2 : 1}>
            {trip.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={palette.textFaint} />
      </Pressable>
      {open ? <Details trip={trip} showAmounts={showAmounts} onOpenTrip={onOpenTrip} /> : null}
    </View>
  );
}

/** When, who with, the biggest spend and where you stand. All of it opens the trip. */
function Details({
  trip,
  showAmounts,
  onOpenTrip,
}: {
  trip: TripCard;
  showAmounts: boolean;
  onOpenTrip: () => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const { balance, topCategory } = trip;
  const who = trip.companions.length > 0 ? `With ${joinNames(trip.companions)}` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={`Opens ${trip.name}`}
      onPress={onOpenTrip}
      style={({ pressed }) => [styles.details, pressed && styles.pressed]}
    >
      {trip.dates ? <Text style={styles.detail}>{trip.dates}</Text> : null}
      {who ? <Text style={styles.detail}>{who}</Text> : null}
      {topCategory ? (
        <Text style={styles.detail}>Biggest spend: {CATEGORY_LABELS[topCategory]}</Text>
      ) : null}
      {balance ? (
        <Text style={[styles.balance, balance.tone === 'owe' ? styles.owe : styles.owed]}>
          {showAmounts ? balance.text : balance.short}
        </Text>
      ) : null}
      <View style={styles.open}>
        <Text style={styles.openText}>Open trip</Text>
        <Ionicons name="arrow-forward" size={16} color={palette.primary} />
      </View>
    </Pressable>
  );
}

/** "4 days, 4 people", with whatever is known. */
function metaLine(trip: TripCard): string {
  return [
    trip.days === null ? null : plural(trip.days, 'day'),
    trip.peopleCount === null ? null : plural(trip.peopleCount, 'person', 'people'),
    trip.hasExpenses ? null : 'No expenses yet',
  ]
    .filter(Boolean)
    .join(SEP);
}

const RAIL = 14;
const YEAR_DOT = 14;
const TRIP_DOT = 10;

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: 10,
    },
    when: {
      width: 34,
      alignItems: 'flex-end',
      paddingTop: 14,
    },
    day: {
      fontFamily: fonts.display,
      fontSize: typeScale.title2,
      lineHeight: 22,
      color: c.text,
    },
    month: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    rail: {
      width: RAIL,
      alignItems: 'center',
    },
    line: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 2,
      backgroundColor: c.primaryLine,
    },
    yearDot: {
      marginTop: 15,
      width: YEAR_DOT,
      height: YEAR_DOT,
      borderRadius: YEAR_DOT / 2,
      backgroundColor: c.text,
    },
    tripDot: {
      marginTop: 20,
      width: TRIP_DOT,
      height: TRIP_DOT,
      borderRadius: TRIP_DOT / 2,
      backgroundColor: c.primary,
    },
    yearHead: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    year: {
      fontFamily: fonts.display,
      fontSize: typeScale.display,
      color: c.text,
      letterSpacing: -0.3,
    },
    meta: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    card: {
      flex: 1,
      minWidth: 0,
      marginVertical: spacing.xs,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card,
    },
    cardOpen: {
      borderColor: c.borderStrong,
    },
    pressed: {
      opacity: 0.7,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    headText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    name: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
    },
    amount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    details: {
      marginHorizontal: 14,
      paddingTop: 10,
      gap: spacing.xs,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    detail: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      lineHeight: 18,
      color: c.text,
    },
    balance: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.small,
      lineHeight: 18,
    },
    owe: { color: c.owe },
    owed: { color: c.owed },
    open: {
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    openText: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.primary,
    },
  });
