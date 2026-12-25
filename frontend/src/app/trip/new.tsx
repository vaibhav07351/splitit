import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { NewTripScreen } from '@/features/groups/screens/NewTripScreen';

export default function NewTripRoute(): ReactNode {
  return <SessionGate loadingLabel="Opening SplitOuting">{() => <NewTripScreen />}</SessionGate>;
}
