import { router, Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { ExpenseList } from '@/features/expenses/components/ExpenseList';
import type { OutboxItem } from '@/features/expenses/hooks/use-trip';
import { useGroupActions } from '@/features/groups/hooks/use-group-actions';
import { PersonPicker } from '@/features/report/components/PersonPicker';
import { ReportView } from '@/features/report/components/ReportView';
import { usePersonReport, useTripReport } from '@/features/report/hooks/use-trip-report';
import { costOfEach } from '@/features/report/utils/trip-report';
import { SettleView } from '@/features/settle/components/SettleView';
import { toUserMessage } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import type { Transfer } from '@/shared/money/ledger';
import { formatRupees } from '@/shared/money/money';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { EmptyState } from '@/shared/ui/EmptyState';
import { HeaderIconButton } from '@/shared/ui/HeaderIconButton';
import { LoadGate } from '@/shared/ui/LoadGate';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { confirmAction } from '@/shared/utils/confirm';
import { shareText } from '@/shared/utils/share';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

type Tab = 'report' | 'expenses' | 'settle';

const TABS = [
  { key: 'report' as const, label: 'Report' },
  { key: 'expenses' as const, label: 'Expenses' },
  { key: 'settle' as const, label: 'Settle' },
];

/** One trip: what it cost you (or a friend), every expense, and settling up. */
export function TripScreen({ groupId }: { groupId: string }): ReactNode {
  const { user } = useSession();
  const uid = user?.id ?? '';
  const data = useTripReport(uid, groupId);
  const groupActions = useGroupActions(uid);
  const [tab, setTab] = useState<Tab>('report');
  const me = data.detail?.myMemberId ?? '';
  // Whose side the report and the expenses are shown from; you until a friend is tapped.
  const [picked, setPicked] = useState<string | null>(null);
  const person = picked ?? me;
  const shown = usePersonReport(data, person);
  const hasExpenses = data.trip.expenses.some((e) => !e.deleted);

  function openCover(): void {
    router.push({ pathname: '/trip/cover/[id]', params: { id: groupId } });
  }

  function addExpense(): void {
    router.push({ pathname: '/expense/new', params: { groupId } });
  }

  async function invite(): Promise<void> {
    try {
      const { url } = await groupActions.createInviteLink(groupId);
      const outcome = await shareText(
        `Join our trip "${data.detail?.group.name ?? ''}" on SplitIt: ${url}`,
      );
      if (outcome === 'copied') {
        notify.success('Invite link copied', 'Paste it in your trip chat.');
      }
    } catch (error) {
      logger.warn('trip', 'Invite link failed', { error: String(error) });
      notify.error("Couldn't make an invite link", toUserMessage(error));
    }
  }

  async function markPaid(t: Transfer): Promise<void> {
    const from = data.names[t.from] ?? 'Someone';
    const to = data.names[t.to] ?? 'someone';
    const ok = await confirmAction(
      'Record this payment?',
      `${from} paid ${to} ${formatRupees(t.amount)}. Only confirm once the money has gone through.`,
      'Record payment',
    );
    if (!ok) {
      return;
    }
    try {
      await data.actions.recordSettlement({
        fromMember: t.from,
        toMember: t.to,
        amountPaise: t.amount,
        paidAt: new Date().toISOString(),
        note: '',
      });
      notify.success('Payment recorded');
    } catch (error) {
      notify.error("Couldn't record the payment", toUserMessage(error));
    }
  }

  if (data.gone) {
    return (
      <Screen>
        <EmptyState
          icon="exit-outline"
          title="You're no longer in this trip"
          message="It was deleted, or you were removed from it."
          actionLabel="Back to your trips"
          onAction={() => router.replace('/')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        tab !== 'settle' ? (
          <View style={styles.footer}>
            {tab === 'report' && hasExpenses ? (
              <Button
                label="Full table"
                variant="secondary"
                style={styles.tableButton}
                onPress={() =>
                  router.push({ pathname: '/trip/table/[id]', params: { id: groupId } })
                }
              />
            ) : null}
            <Button
              label="Add expense"
              icon="add"
              style={styles.addButton}
              onPress={addExpense}
              disabled={!data.detail}
            />
          </View>
        ) : undefined
      }
    >
      <Stack.Screen
        options={{
          title: data.detail?.group.name ?? 'Trip',
          headerRight: () => (
            <View style={styles.headerActions}>
              <HeaderIconButton
                icon="create-outline"
                label="Edit trip"
                onPress={() =>
                  router.push({ pathname: '/trip/edit/[id]', params: { id: groupId } })
                }
              />
              <HeaderIconButton
                icon="person-add-outline"
                label="Invite friends"
                onPress={() => void invite()}
              />
            </View>
          ),
        }}
      />
      <LoadGate
        load={data.load}
        loadingLabel="Opening the trip"
        errorTitle="Couldn't open the trip"
      >
        {data.detail && data.report && data.settle && shown.report && shown.insights ? (
          <View style={styles.body}>
            <SegmentedTabs items={TABS} value={tab} onChange={setTab} />
            <ParkedChanges
              parked={data.trip.parked}
              onRetry={(opId) => void data.actions.retryParked(opId)}
              onDiscard={(opId) => void data.actions.discardParked(opId)}
            />
            {tab !== 'settle' && hasExpenses ? (
              <PersonPicker
                costs={costOfEach(data.report, me)}
                names={data.names}
                value={person}
                onPick={setPicked}
              />
            ) : null}
            {tab === 'report' ? (
              hasExpenses ? (
                <ReportView
                  report={shown.report}
                  insights={shown.insights}
                  settle={data.settle}
                  covers={data.detail.group.covers}
                  person={person}
                  people={data.report.people}
                  names={data.names}
                  onSettle={() => setTab('settle')}
                  onCover={openCover}
                />
              ) : (
                <EmptyState
                  icon="pie-chart-outline"
                  title="Your report starts with the first expense"
                  message="It shows what the trip cost you, what the group spent, and who owes whom."
                />
              )
            ) : null}
            {tab === 'expenses' ? (
              <ExpenseList
                expenses={data.trip.expenses}
                person={person}
                names={data.names}
                pendingKeys={data.trip.pendingKeys}
                onAdd={addExpense}
                onOpen={(e) =>
                  router.push({ pathname: '/expense/[id]', params: { id: e.id, groupId } })
                }
              />
            ) : null}
            {tab === 'settle' ? (
              <SettleView
                settle={data.settle}
                covers={data.detail.group.covers}
                onCover={openCover}
                me={me}
                names={data.names}
                onMarkPaid={(t) => void markPaid(t)}
              />
            ) : null}
          </View>
        ) : (
          <EmptyState
            icon="cloud-offline-outline"
            title="This trip isn't on this phone yet"
            message="Connect to the internet once to load it."
          />
        )}
      </LoadGate>
    </Screen>
  );
}

/** Changes the server refused or that clashed with someone's edit: the person decides. */
function ParkedChanges({
  parked,
  onRetry,
  onDiscard,
}: {
  parked: readonly OutboxItem[];
  onRetry: (opId: string) => void;
  onDiscard: (opId: string) => void;
}): ReactNode {
  const themed = useStyles(makeStyles);
  if (parked.length === 0) {
    return null;
  }
  return (
    <View style={styles.parked}>
      {parked.map((item) => (
        <Card key={item.opId} tone="raised">
          <Text style={themed.parkedTitle}>
            {item.expense?.title ?? (item.entity === 'settlement' ? 'A payment' : 'A change')}{' '}
            wasn't saved
          </Text>
          <Text style={themed.parkedText}>{item.parked?.message}</Text>
          <View style={styles.parkedActions}>
            {item.parked?.reason === 'conflict' ? (
              <Button label="Keep mine" size="sm" onPress={() => onRetry(item.opId)} />
            ) : (
              <Button label="Try again" size="sm" onPress={() => onRetry(item.opId)} />
            )}
            <Button
              label={item.parked?.reason === 'conflict' ? 'Keep theirs' : 'Discard'}
              size="sm"
              variant="secondary"
              onPress={() => onDiscard(item.opId)}
            />
          </View>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tableButton: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  addButton: {
    flex: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  parked: {
    gap: spacing.sm,
  },
  parkedActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    parkedTitle: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    parkedText: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
      marginTop: 2,
    },
  });
