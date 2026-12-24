import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { CoverScreen } from '@/features/cover/screens/CoverScreen';

export default function CoverRoute(): ReactNode {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">{() => <CoverScreen groupId={id} />}</SessionGate>
  );
}
