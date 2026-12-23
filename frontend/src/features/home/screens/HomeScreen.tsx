import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { useTripsOverview } from '@/features/home/hooks/use-trips-overview';
import type { TripCard, TripsOverview, YearSection } from '@/features/home/utils/trips-by-year';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { EmptyState } from '@/shared/ui/EmptyState';
import { HeaderIconButton } from '@/shared/ui/HeaderIconButton';
import { LoadGate } from '@/shared/ui/LoadGate';
import { Screen } from '@/shared/ui/Screen';
import { formatRupees } from '@/shared/money/money';
import { SEP } from '@/shared/utils/text';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

/** The app's start: sign-in when signed out, else the person's trips. */
export function HomeScreen(): ReactNode {
  return (
    <SessionGate loadingLabel="Opening SplitIt">{(uid) => <TripsList uid={uid} />}</SessionGate>
  );
}

function TripsList({ uid }: { uid: string }): ReactNode {
  const { overview, load, showAmounts, toggleAmounts } = useTripsOverview(uid);
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);

  return (
    <Screen
      footer={
        overview.tripCount > 0 ? (
          <Button label="New trip" icon="add" onPress={() => router.push('/trip/new')} />
        ) : undefined
      }
    >
      <View style={styles.header}>
        <BrandMark size={28} />
        <View style={styles.headerActions}>
          {overview.tripCount > 0 ? (
            <HeaderIconButton
              icon={showAmounts ? 'eye-off-outline' : 'eye-outline'}
              label={showAmounts ? 'Hide amounts' : 'Show amounts'}
              onPress={toggleAmounts}
            />
          ) : null}
          <HeaderIconButton
            icon="settings-outline"
            label="Settings"
            onPress={() => router.push('/settings')}
          />
        </View>
      </View>
      <Text style={[typography.heading, styles.title]} accessibilityRole="header">
        Your trips
      </Text>
      <LoadGate load={load} loadingLabel="Loading your trips" errorTitle="Couldn't load your trips">
        {overview.tripCount === 0 ? (
          <EmptyState
            icon="airplane-outline"
            title="No trips yet"
            message="Start a trip and add your friends. Every expense shows the full amount and each person's share."
            actionLabel="Start a trip"
            onAction={() => router.push('/trip/new')}
          />
        ) : (
          <>
            <Text style={[typography.subtitle, styles.summary]}>
              {summaryLine(overview)}
              {showAmounts ? (
                <Text style={styles.summaryAmount}>
                  {SEP}
                  {formatRupees(overview.totalPaise)} spent
                </Text>
              ) : null}
            </Text>
            <View style={styles.years}>
              {overview.years.map((y) => (
                <YearBlock key={y.year} section={y} showAmounts={showAmounts} />
              ))}
            </View>
          </>
        )}
      </LoadGate>
    </Screen>
  );
}

/** "1 trip in 2026", "3 trips in 2026", "3 trips over 2 years". */
function summaryLine(o: TripsOverview): string {
  const trips = plural(o.tripCount, 'trip');
  return o.yearCount === 1
    ? `${trips} in ${o.years[0]?.year ?? ''}`
    : `${trips} over ${o.yearCount} years`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function YearBlock({
  section,
  showAmounts,
}: {
  section: YearSection;
  showAmounts: boolean;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  return (
    <View style={styles.year}>
      <View style={styles.yearHead}>
        <Text style={styles.yearText} accessibilityRole="header">
          {section.year}
        </Text>
        <Text style={typography.caption}>
          {plural(section.tripCount, 'trip')}
          {showAmounts ? `${SEP}${formatRupees(section.totalPaise)}` : ''}
        </Text>
      </View>
      <View style={styles.list}>
        {section.trips.map((t) => (
          <TripRow key={t.id} trip={t} showAmounts={showAmounts} />
        ))}
      </View>
    </View>
  );
}

function TripRow({ trip, showAmounts }: { trip: TripCard; showAmounts: boolean }): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  const amount = showAmounts && trip.hasExpenses;
  return (
    <Card
      onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}
      accessibilityLabel={`Open ${trip.name}, ${trip.dates}${amount ? `, you spent ${formatRupees(trip.spentPaise)}` : ''}`}
    >
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>
            {trip.name}
          </Text>
          <Text style={typography.caption} numberOfLines={1}>
            {trip.dates}
            {showAmounts && !trip.hasExpenses ? `${SEP}No expenses yet` : ''}
          </Text>
        </View>
        {amount ? (
          <View style={styles.spent}>
            <Text style={styles.spentAmount} numberOfLines={1}>
              {formatRupees(trip.spentPaise)}
            </Text>
            <Text style={typography.caption}>you spent</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={18} color={palette.textFaint} />
      </View>
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: spacing.sm,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    title: {
      marginTop: spacing.lg,
    },
    summary: {
      marginTop: spacing.xs,
    },
    summaryAmount: {
      fontFamily: fonts.bodySemiBold,
      color: c.text,
    },
    years: {
      marginTop: spacing.lg,
      gap: spacing.xl,
    },
    year: {
      gap: spacing.sm + spacing.xs,
    },
    yearHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    yearText: {
      fontFamily: fonts.display,
      fontSize: typeScale.title1,
      color: c.text,
      letterSpacing: -0.3,
    },
    list: {
      gap: spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    name: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
    },
    spent: {
      alignItems: 'flex-end',
      flexShrink: 0,
    },
    spentAmount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
  });
