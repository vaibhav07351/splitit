import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { TripPeopleScreen } from '@/features/report/screens/TripPeopleScreen';

export default function TripPeopleRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">
      {(uid) => <TripPeopleScreen uid={uid} groupId={id} />}
    </SessionGate>
  );
}
