import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { TripTableScreen } from '@/features/report/screens/TripTableScreen';

export default function TripTableRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">
      {() => <TripTableScreen groupId={id} />}
    </SessionGate>
  );
}
