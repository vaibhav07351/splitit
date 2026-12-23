import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import {
  TripDetailsFields,
  type TripDetails,
} from '@/features/groups/components/TripDetailsFields';
import { MAX_MEMBER_NAME, useGroupActions } from '@/features/groups/hooks/use-group-actions';
import { tripDatesProblem } from '@/features/groups/utils/trip-dates';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { TextField } from '@/shared/ui/TextField';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

/** Start a trip: a name, optional dates, and the friends on it (they join later by link). */
export function NewTripScreen(): ReactNode {
  const { user } = useSession();
  const actions = useGroupActions(user?.id ?? '');
  const typography = useStyles(makeTypography);
  const [details, setDetails] = useState<TripDetails>({ name: '', startsOn: null, endsOn: null });
  const problem = tripDatesProblem(details.startsOn, details.endsOn);
  const name = details.name;
  const [friend, setFriend] = useState('');
  const [friends, setFriends] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function addFriend(): void {
    const clean = friend.trim().replace(/\s+/g, ' ');
    if (clean && !friends.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      setFriends([...friends, clean]);
    }
    setFriend('');
  }

  async function onCreate(): Promise<void> {
    if (!user || !name.trim() || problem) {
      return;
    }
    setSaving(true);
    try {
      const pending = friend.trim() ? [...friends, friend.trim()] : friends;
      const detail = await actions.createGroup({
        name: name.trim(),
        startsOn: details.startsOn,
        endsOn: details.endsOn,
        members: pending,
      });
      router.replace({ pathname: '/trip/[id]', params: { id: detail.group.id } });
    } catch (error) {
      notify.error("Couldn't start the trip", toUserMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button
          label="Start trip"
          loading={saving}
          disabled={!name.trim() || Boolean(problem) || saving}
          onPress={() => void onCreate()}
        />
      }
    >
      <TripDetailsFields value={details} onChange={setDetails} problem={problem} autoFocusName />
      <SectionTitle title="Who's coming" />
      <Text style={[typography.caption, styles.hint]}>
        Add friends by name. You can send them a link to join later, and they pick their name.
      </Text>
      <View style={styles.addRow}>
        <View style={styles.addField}>
          <TextField
            label="Friend's name"
            placeholder="Vimal"
            value={friend}
            onChangeText={setFriend}
            maxLength={MAX_MEMBER_NAME}
            onSubmitEditing={addFriend}
            returnKeyType="done"
            blurOnSubmit={false}
          />
        </View>
        <Button label="Add" size="sm" variant="secondary" onPress={addFriend} />
      </View>
      <View style={styles.chips}>
        <Chip label={`${user?.displayName ?? 'You'} (you)`} selected />
        {friends.map((f) => (
          <Chip
            key={f}
            label={`${f}  x`}
            onPress={() => setFriends(friends.filter((x) => x !== f))}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: {
    marginBottom: spacing.sm,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  addField: {
    flex: 1,
    minWidth: 0,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
