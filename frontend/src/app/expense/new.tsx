import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { ExpenseScreen } from '@/features/expenses/screens/ExpenseScreen';

export default function NewExpenseRoute(): ReactNode {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  return (
    <SessionGate loadingLabel="Opening the trip">
      {() => <ExpenseScreen groupId={groupId} />}
    </SessionGate>
  );
}
