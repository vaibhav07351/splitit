import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { EditTripScreen } from '@/features/groups/screens/EditTripScreen';

export default function EditTripRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">
      {() => <EditTripScreen groupId={id} />}
    </SessionGate>
  );
}
