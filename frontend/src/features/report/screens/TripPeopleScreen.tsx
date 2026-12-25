import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  activeMembers,
  MAX_MEMBER_NAME,
  useGroupActions,
} from '@/features/groups/hooks/use-group-actions';
import type { Member } from '@/features/groups/types/group';
import { useTripReport } from '@/features/report/hooks/use-trip-report';
import { balanceLine } from '@/features/report/utils/balance-line';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { LoadGate } from '@/shared/ui/LoadGate';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { TextField } from '@/shared/ui/TextField';
import { confirmAction } from '@/shared/utils/confirm';
import { shareText } from '@/shared/utils/share';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

/** Who is on the trip: add or remove friends, share or turn off invite links, leave or delete. */
export function TripPeopleScreen({ uid, groupId }: { uid: string; groupId: string }): ReactNode {
  const { detail, gone, settle, names, load } = useTripReport(uid, groupId);
  const actions = useGroupActions(uid);
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState(false);

  /** Runs one change at a time; true when it worked, else the person is told why not. */
  async function run(failure: string, change: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    try {
      await change();
      return true;
    } catch (error) {
      notify.error(failure, toUserMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (gone || (load.status === 'ready' && !detail)) {
    return (
      <Screen>
        <EmptyState
          icon="alert-circle-outline"
          title="This trip isn't available"
          message="You may have left it, or it was deleted."
          actionLabel="Back to your trips"
          onAction={() => router.replace('/')}
        />
      </Screen>
    );
  }

  const me = detail?.myMemberId ?? '';
  const isManager = detail !== null && detail.managerMemberId === me;
  const people = detail ? activeMembers(detail) : [];
  const othersJoined = people.some((m) => m.joined && m.id !== me);
  const tripName = detail?.group.name ?? '';

  /** " Vimal owes you Rs 650." when there is money open, for the confirmations. */
  function openMoney(member: string): string {
    return settle?.balances[member] ? ` ${balanceLine(settle, member, names).text}.` : '';
  }

  async function invite(): Promise<void> {
    await run("Couldn't make an invite link", async () => {
      const url = await actions.createInviteLink(groupId);
      const outcome = await shareText(`Join our trip "${tripName}" on SplitOuting: ${url}`);
      if (outcome === 'copied') {
        notify.success('Invite link copied', 'Paste it in your trip chat.');
      }
    });
  }

  async function addFriend(): Promise<void> {
    const name = friend.trim();
    if (!name || busy) {
      return;
    }
    const added = await run(`Couldn't add ${name}`, async () => {
      await actions.addFriend(groupId, name);
    });
    if (added) {
      setFriend('');
    }
  }

  async function remove(member: Member): Promise<void> {
    const ok = await confirmAction(
      `Remove ${member.displayName}?`,
      `Expenses they are in stay as they are.${openMoney(member.id)}${
        member.joined
          ? ' They stop seeing this trip, and invite links shared so far stop working.'
          : ''
      }`,
      'Remove',
    );
    if (ok) {
      await run(`Couldn't remove ${member.displayName}`, () =>
        actions.removeFriend(groupId, member.id),
      );
    }
  }

  async function turnOffLinks(): Promise<void> {
    const ok = await confirmAction(
      'Turn off invite links?',
      'Links shared so far stop working. People already on the trip stay, and you can share a new link any time.',
      'Turn off links',
      { tone: 'danger' },
    );
    if (ok) {
      const done = await run("Couldn't turn off the links", () =>
        actions.turnOffInviteLinks(groupId),
      );
      if (done) {
        notify.success('Invite links are off');
      }
    }
  }

  async function leave(): Promise<void> {
    const ok = await confirmAction(
      'Leave this trip?',
      `It disappears from your phone. Your friends keep it, with the expenses you are in.${openMoney(me)}`,
      'Leave trip',
    );
    if (ok && (await run("Couldn't leave the trip", () => actions.leaveTrip(groupId, me)))) {
      router.replace('/');
    }
  }

  async function deleteTrip(): Promise<void> {
    const ok = await confirmAction(
      `Delete "${tripName}"?`,
      'Every expense and payment in it disappears for everyone on the trip. This cannot be undone.',
      'Delete trip',
    );
    if (ok && (await run("Couldn't delete the trip", () => actions.deleteTrip(groupId)))) {
      router.replace('/');
    }
  }

  return (
    <Screen
      footer={
        <Button
          label="Invite friends"
          icon="share-social-outline"
          disabled={!detail || busy}
          onPress={() => void invite()}
        />
      }
    >
      <LoadGate load={load} loadingLabel="Opening the trip" errorTitle="Couldn't open the trip">
        <Text style={typography.caption}>
          Friends who open your invite link see this trip and pick their name.
        </Text>
        <SectionTitle title="On this trip" />
        {people.map((m) => (
          <View key={m.id} style={styles.person}>
            <View style={styles.personText}>
              <Text style={styles.name} numberOfLines={2}>
                {m.id === me ? `${m.displayName} (you)` : m.displayName}
              </Text>
              <Text style={typography.caption}>{statusOf(m, detail?.managerMemberId)}</Text>
            </View>
            {m.id !== me && (isManager || !m.joined) ? (
              <Button
                label="Remove"
                variant="secondary"
                size="sm"
                accessibilityLabel={`Remove ${m.displayName}`}
                disabled={busy}
                onPress={() => void remove(m)}
              />
            ) : null}
          </View>
        ))}
        <View style={styles.addRow}>
          <View style={styles.addField}>
            <TextField
              label="Add a friend by name"
              placeholder="Name"
              value={friend}
              onChangeText={setFriend}
              maxLength={MAX_MEMBER_NAME}
              onSubmitEditing={() => void addFriend()}
              returnKeyType="done"
            />
          </View>
          <Button
            label="Add"
            variant="secondary"
            style={styles.addButton}
            disabled={!friend.trim() || busy}
            onPress={() => void addFriend()}
          />
        </View>

        <SectionTitle title="More" />
        <View style={styles.more}>
          <Button
            label="Turn off invite links"
            variant="secondary"
            disabled={busy}
            onPress={() => void turnOffLinks()}
          />
          {othersJoined ? (
            <Button
              label="Leave trip"
              variant="secondary"
              disabled={busy}
              onPress={() => void leave()}
            />
          ) : null}
          {isManager ? (
            <Button
              label="Delete trip"
              variant="danger"
              disabled={busy}
              onPress={() => void deleteTrip()}
            />
          ) : null}
        </View>
      </LoadGate>
    </Screen>
  );
}

function statusOf(member: Member, managerId: string | undefined): string {
  if (!member.joined) {
    return 'Not joined yet';
  }
  return member.id === managerId ? 'Runs this trip' : 'Joined';
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    person: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 60,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    personText: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.lead,
      color: c.text,
    },
    addRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    addField: {
      flex: 1,
      minWidth: 0,
    },
    addButton: {
      // Lines up with the text field, which keeps this gap below itself.
      marginBottom: spacing.md,
    },
    more: {
      gap: spacing.sm,
    },
  });
