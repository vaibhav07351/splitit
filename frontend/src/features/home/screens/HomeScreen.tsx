import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { TripTimeline } from '@/features/home/components/TripTimeline';
import { useTripsOverview } from '@/features/home/hooks/use-trips-overview';
import type { TripsOverview } from '@/features/home/utils/trips-by-year';
import { formatRupeesRounded } from '@/shared/money/money';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { HeaderIconButton } from '@/shared/ui/HeaderIconButton';
import { LoadGate } from '@/shared/ui/LoadGate';
import { Screen } from '@/shared/ui/Screen';
import { plural, SEP } from '@/shared/utils/text';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

/** The app's start: sign-in when signed out, else the person's trips. */
export function HomeScreen(): ReactNode {
  return (
    <SessionGate loadingLabel="Opening SplitOuting">{(uid) => <TripsList uid={uid} />}</SessionGate>
  );
}

function TripsList({ uid }: { uid: string }): ReactNode {
  const { overview, load, showAmounts, toggleAmounts, openId, toggleTrip } = useTripsOverview(uid);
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
              {summaryLine(overview, showAmounts)}
            </Text>
            <TripTimeline
              years={overview.years}
              showAmounts={showAmounts}
              openId={openId}
              onToggle={toggleTrip}
              onOpenTrip={(id) => router.push({ pathname: '/trip/[id]', params: { id } })}
            />
          </>
        )}
      </LoadGate>
    </Screen>
  );
}

/** "5 trips", then the days away and what they cost you, when known and shown. */
function summaryLine(o: TripsOverview, showAmounts: boolean): string {
  return [
    plural(o.tripCount, 'trip'),
    o.dayCount > 0 ? `${plural(o.dayCount, 'day')} away` : null,
    showAmounts ? `${formatRupeesRounded(o.totalPaise)} spent` : null,
  ]
    .filter(Boolean)
    .join(SEP);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summary: {
    marginBottom: spacing.sm,
  },
});
