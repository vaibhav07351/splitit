import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';

export default function SettingsRoute(): ReactNode {
  return <SessionGate loadingLabel="Opening settings">{() => <SettingsScreen />}</SessionGate>;
}
