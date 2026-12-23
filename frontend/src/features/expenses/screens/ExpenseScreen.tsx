import { Stack } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { useTrip, useTripActions } from '@/features/expenses/hooks/use-trip';
import { CATEGORIES, CATEGORY_LABELS } from '@/features/expenses/types/expense';
import {
  buildExpenseInput,
  emptyForm,
  formFromExpense,
  MAX_TITLE,
  type ExpenseForm,
} from '@/features/expenses/utils/expense-form';
import { parseQuickAdd } from '@/features/expenses/utils/quick-add';
import { activeMembers, memberNames } from '@/features/groups/hooks/use-group-actions';
import { useGroup } from '@/features/groups/hooks/use-groups';
import { toUserMessage } from '@/shared/errors/app-error';
import { formatRupees } from '@/shared/money/money';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { EmptyState } from '@/shared/ui/EmptyState';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { useSafeBack } from '@/shared/ui/HeaderBack';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { TextField } from '@/shared/ui/TextField';
import { ToggleRow } from '@/shared/ui/ToggleRow';
import { confirmAction } from '@/shared/utils/confirm';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

const METHODS = [
  { key: 'equal' as const, label: 'Equally' },
  { key: 'exact' as const, label: 'Exact amounts' },
];

/** Add a new expense, or edit one (expenseId set). */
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
  const typography = useStyles(makeTypography);
  // Opened from a link there may be no history: go to the trip instead.
  const back = useSafeBack({ pathname: '/trip/[id]', params: { id: groupId } });
  const existing = expenseId ? trip.expenses.find((e) => e.id === expenseId) : undefined;
  const members = useMemo(() => (detail ? activeMembers(detail) : []), [detail]);
  const names = useMemo(() => (detail ? memberNames(detail) : {}), [detail]);

  const [form, setForm] = useState<ExpenseForm | null>(null);
  const [line, setLine] = useState('');
  const [lineProblem, setLineProblem] = useState('');
  const [saving, setSaving] = useState(false);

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
            members.map((m) => m.id),
            new Date(),
          ),
    );
  }, [form, detail, existing, expenseId, me, members]);

  if (!detail || !form) {
    return (
      <Screen>
        <EmptyState icon="hourglass-outline" title="Opening the trip" />
      </Screen>
    );
  }
  const current = form;
  const result = buildExpenseInput(current, me);
  const set = (patch: Partial<ExpenseForm>) => setForm({ ...current, ...patch });

  function fillFromLine(): void {
    const parsed = parseQuickAdd(
      line,
      members.map((m) => ({ id: m.id, name: m.id === me ? 'me' : m.displayName })),
      me,
    );
    if (!parsed.ok) {
      setLineProblem(parsed.problem);
      return;
    }
    setLineProblem('');
    const d = parsed.draft;
    set({
      amountText: String(d.amountPaise / 100),
      title: d.title,
      category: d.category,
      payerId: d.payerId,
      memberIds: d.memberIds,
      method: 'equal',
    });
    if (d.assumedEveryone) {
      notify.info('Split with everyone', 'No names were typed. Change who shares it below.');
    }
  }

  function toggleMember(id: string): void {
    const has = current.memberIds.includes(id);
    set({
      memberIds: has ? current.memberIds.filter((m) => m !== id) : [...current.memberIds, id],
    });
  }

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

  const shareLine = result.ok
    ? current.personal
      ? 'Only yours. It counts in your spending, never in who owes whom.'
      : result.perPerson.every((p) => p === result.perPerson[0])
        ? `${formatRupees(result.perPerson[0] ?? 0)} each`
        : result.perPerson
            .map((p, i) => `${names[current.memberIds[i] ?? ''] ?? ''} ${formatRupees(p)}`)
            .join(', ')
    : result.problem;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Text style={typography.caption} numberOfLines={2}>
            {shareLine}
          </Text>
          <Button label="Save" loading={saving} disabled={saving} onPress={() => void onSave()} />
        </View>
      }
    >
      <Stack.Screen options={{ title: expenseId ? 'Edit expense' : 'Add expense' }} />
      {!expenseId ? (
        <View style={styles.quick}>
          <TextField
            label="Type it in one line"
            placeholder="1300 paragliding video me + vimal"
            value={line}
            onChangeText={setLine}
            onSubmitEditing={fillFromLine}
            returnKeyType="done"
            error={lineProblem || undefined}
          />
          <Button label="Fill in" size="sm" variant="secondary" onPress={fillFromLine} />
        </View>
      ) : null}

      <TextField
        label="Amount (Rs)"
        placeholder="1300"
        keyboardType="decimal-pad"
        value={current.amountText}
        onChangeText={(amountText) => set({ amountText })}
      />
      <TextField
        label="What for"
        placeholder="Paragliding video + photos"
        value={current.title}
        maxLength={MAX_TITLE}
        onChangeText={(title) => set({ title })}
      />

      <SectionTitle title="Category" />
      <View style={styles.chips}>
        {CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={CATEGORY_LABELS[c]}
            selected={current.category === c}
            onPress={() => set({ category: c })}
          />
        ))}
      </View>

      <ToggleRow
        title="Just mine"
        hint="A personal spend: counts in what the trip cost you, not split with anyone."
        value={current.personal}
        onChange={(personal) => set({ personal })}
      />

      {!current.personal ? (
        <>
          <SectionTitle title="Paid by" />
          <View style={styles.chips}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={names[m.id] ?? m.displayName}
                selected={current.payerId === m.id}
                onPress={() => set({ payerId: m.id })}
              />
            ))}
          </View>
          <SectionTitle title="Split between" />
          <View style={styles.chips}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={names[m.id] ?? m.displayName}
                selected={current.memberIds.includes(m.id)}
                onPress={() => toggleMember(m.id)}
              />
            ))}
          </View>
          <SegmentedTabs
            items={METHODS}
            value={current.method}
            onChange={(method) => set({ method })}
            size="sm"
            style={styles.methods}
          />
          {current.method === 'exact'
            ? current.memberIds.map((id) => (
                <TextField
                  key={id}
                  label={names[id] ?? 'Member'}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={current.exactText[id] ?? ''}
                  onChangeText={(text) => set({ exactText: { ...current.exactText, [id]: text } })}
                />
              ))
            : null}
        </>
      ) : null}

      {expenseId ? (
        <Button
          label="Delete expense"
          variant="danger"
          icon="trash-outline"
          onPress={() => void onDelete()}
          style={styles.delete}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: {
    gap: spacing.sm,
  },
  quick: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  methods: {
    marginVertical: spacing.sm,
  },
  delete: {
    marginTop: spacing.xl,
  },
});
