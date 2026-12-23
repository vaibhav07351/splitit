import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { TripScreen } from '@/features/report/screens/TripScreen';

export default function TripRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">{() => <TripScreen groupId={id} />}</SessionGate>
  );
}
