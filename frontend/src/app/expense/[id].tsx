import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { ExpenseScreen } from '@/features/expenses/screens/ExpenseScreen';

export default function EditExpenseRoute(): ReactNode {
  const { id, groupId } = useLocalSearchParams<{ id: string; groupId: string }>();
  return (
    <SessionGate loadingLabel="Opening the expense">
      {() => <ExpenseScreen groupId={groupId} expenseId={id} />}
    </SessionGate>
  );
}
