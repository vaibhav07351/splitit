import { Stack } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { ExpenseDateButton } from '@/features/expenses/components/ExpenseDateButton';
import { ExpenseFields } from '@/features/expenses/components/ExpenseFields';
import { useCategories } from '@/features/expenses/hooks/use-categories';
import { useTrip, useTripActions } from '@/features/expenses/hooks/use-trip';
import {
  buildExpenseInput,
  emptyForm,
  formFromExpense,
  type ExpenseForm,
} from '@/features/expenses/utils/expense-form';
import { guessCategory } from '@/features/expenses/utils/guess-category';
import { activeMembers, memberNames } from '@/features/groups/hooks/use-group-actions';
import { useGroup } from '@/features/groups/hooks/use-groups';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSafeBack } from '@/shared/ui/HeaderBack';
import { HeaderIconButton } from '@/shared/ui/HeaderIconButton';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { confirmAction } from '@/shared/utils/confirm';

/** Add a new expense, or edit one (expenseId set). Everything fits on one screen. */
export function ExpenseScreen({
  groupId,
  expenseId,
}: {
  groupId: string;
  expenseId?: string;
}): ReactNode {
  const { user } = useSession();
  const uid = user?.id ?? '';
  const { detail } = useGroup(uid, groupId);
  const { trip } = useTrip(uid, groupId);
  const me = detail?.myMemberId ?? '';
  const actions = useTripActions(uid, groupId, me);
  const categories = useCategories(uid, groupId);
  // Opened from a link there may be no history: go to the trip instead.
  const back = useSafeBack({ pathname: '/trip/[id]', params: { id: groupId } });
  const existing = expenseId ? trip.expenses.find((e) => e.id === expenseId) : undefined;
  const [form, setForm] = useState<ExpenseForm | null>(null);
  const [saving, setSaving] = useState(false);

  // The trip's people, plus anyone since removed who is already in this expense.
  const people = useMemo(() => {
    if (!detail) {
      return [];
    }
    const active = new Set(activeMembers(detail).map((m) => m.id));
    const inIt = new Set(
      [...(existing?.payers ?? []), ...(existing?.shares ?? [])].map((p) => p.member),
    );
    const names = memberNames(detail);
    return detail.members
      .filter((m) => active.has(m.id) || inIt.has(m.id))
      .map((m) => ({ id: m.id, name: names[m.id] ?? m.displayName }));
  }, [detail, existing]);

  // Start the form once the trip is loaded (from the stored expense when editing).
  useEffect(() => {
    if (form || !detail || (expenseId && !existing)) {
      return;
    }
    setForm(
      existing
        ? formFromExpense(existing)
        : emptyForm(
            me,
            people.map((p) => p.id),
            new Date(),
          ),
    );
  }, [form, detail, existing, expenseId, me, people]);

  if (!form || !categories.ready) {
    return (
      <Screen>
        <EmptyState icon="hourglass-outline" title="Opening the trip" />
      </Screen>
    );
  }
  const current = form;
  const category = current.pickedCategory ?? guessCategory(current.title, categories.history);
  const result = buildExpenseInput(current, me, category);

  async function onSave(): Promise<void> {
    if (!result.ok) {
      notify.error('Check the expense', result.problem);
      return;
    }
    setSaving(true);
    try {
      await actions.saveExpense(result.input, expenseId);
      back();
    } catch (error) {
      notify.error("Couldn't save", toUserMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(): Promise<void> {
    if (!expenseId) {
      return;
    }
    const ok = await confirmAction(
      'Delete this expense?',
      'Everyone in the trip will see it removed.',
      'Delete',
    );
    if (ok) {
      await actions.removeExpense(expenseId);
      back();
    }
  }

  return (
    <Screen
      contentStyle={styles.content}
      footer={
        <Button
          label="Save expense"
          loading={saving}
          disabled={saving}
          onPress={() => void onSave()}
        />
      }
    >
      <Stack.Screen
        options={{
          title: expenseId ? 'Edit expense' : 'Add expense',
          headerRight: () => (
            <View style={styles.header}>
              <ExpenseDateButton
                spentAt={current.spentAt}
                onChange={(spentAt) => setForm({ ...current, spentAt })}
              />
              {expenseId ? (
                <HeaderIconButton
                  icon="trash-outline"
                  label="Delete expense"
                  onPress={() => void onDelete()}
                />
              ) : null}
            </View>
          ),
        }}
      />
      <ExpenseFields
        form={current}
        onChange={(patch) => setForm({ ...current, ...patch })}
        category={category}
        categories={categories}
        people={people}
        shares={result.ok ? result.perPerson : []}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 12,
    paddingBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
