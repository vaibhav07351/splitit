import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { JoinScreen } from '@/features/groups/screens/JoinScreen';

export default function JoinRoute(): ReactNode {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <JoinScreen token={token} />;
}
