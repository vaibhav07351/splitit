import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SessionGate } from '@/features/auth/components/SessionGate';
import { useGroupActions } from '@/features/groups/hooks/use-group-actions';
import type { InvitePreview } from '@/features/groups/types/group';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { Chip } from '@/shared/ui/Chip';
import { EmptyState } from '@/shared/ui/EmptyState';
import { LoadingState } from '@/shared/ui/LoadingState';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; preview: InvitePreview }
  | { kind: 'error'; message: string };

/** Opening an invite link: see the trip, say which name is you, join. */
export function JoinScreen({ token }: { token: string }): ReactNode {
  return (
    <SessionGate loadingLabel="Opening the invite">
      {(uid) => <JoinInvite uid={uid} token={token} />}
    </SessionGate>
  );
}

function JoinInvite({ uid, token }: { uid: string; token: string }): ReactNode {
  const actions = useGroupActions(uid);
  const typography = useStyles(makeTypography);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [claim, setClaim] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let cancelled = false;
    actions
      .previewInvite(token)
      .then((preview) => !cancelled && setLoad({ kind: 'ready', preview }))
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoad({ kind: 'error', message: toUserMessage(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [actions, token]);

  async function onJoin(): Promise<void> {
    setJoining(true);
    try {
      const detail = await actions.joinGroup(token, claim);
      router.replace({ pathname: '/trip/[id]', params: { id: detail.group.id } });
    } catch (error) {
      notify.error("Couldn't join", toUserMessage(error));
    } finally {
      setJoining(false);
    }
  }

  if (load.kind === 'loading') {
    return <LoadingState label="Opening the invite" />;
  }
  if (load.kind === 'error') {
    return (
      <Screen>
        <EmptyState icon="link-outline" title="This invite doesn't work" message={load.message} />
      </Screen>
    );
  }
  const { preview } = load;
  return (
    <Screen
      footer={
        <Button
          label={claim ? 'Join as this person' : 'Join the trip'}
          loading={joining}
          disabled={joining}
          onPress={() => void onJoin()}
        />
      }
    >
      <Text style={typography.title}>{preview.groupName}</Text>
      <Text style={[typography.subtitle, styles.sub]}>
        {preview.memberCount} {preview.memberCount === 1 ? 'person' : 'people'} on this trip
      </Text>
      {preview.placeholders.length > 0 ? (
        <>
          <SectionTitle title="Which one is you?" />
          <Text style={[typography.caption, styles.sub]}>
            Your friends may have added you by name already. Pick it so the expenses with your name
            become yours.
          </Text>
          <View style={styles.chips}>
            {preview.placeholders.map((m) => (
              <Chip
                key={m.id}
                label={m.displayName}
                selected={claim === m.id}
                onPress={() => setClaim(claim === m.id ? null : m.id)}
              />
            ))}
          </View>
          <Text style={typography.caption}>Not listed? Just join, and you are added as new.</Text>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: {
    marginBottom: spacing.md,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
});
