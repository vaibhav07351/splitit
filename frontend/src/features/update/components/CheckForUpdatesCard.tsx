import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppUpdates, type CheckOutcome } from '@/features/update/hooks/use-app-updates';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { notify } from '@/shared/ui/notify';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

function outcomeText(outcome: CheckOutcome): string {
  switch (outcome.kind) {
    case 'restarting':
      return 'Installing the latest fix...';
    case 'store':
      return `Version ${outcome.latest} is on the Play Store.`;
    case 'current':
      return "You're on the latest version.";
    case 'offline':
      return "Couldn't check. Try again when you're online.";
  }
}

/** Settings: which version is running, and a button to look for updates right now. */
export function CheckForUpdatesCard(): ReactNode {
  const styles = useStyles(makeStyles);
  const { checkNow, openStore, versionLabel } = useAppUpdates();
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);

  async function onCheck(): Promise<void> {
    setChecking(true);
    setOutcome(null);
    try {
      setOutcome(await checkNow());
    } catch (error) {
      notify.error('Could not check for updates', toUserMessage(error));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.label}>App version</Text>
        <Text style={styles.value} numberOfLines={1} selectable>
          {versionLabel}
        </Text>
      </View>
      {outcome ? (
        <Text style={styles.outcome} accessibilityLiveRegion="polite">
          {outcomeText(outcome)}
        </Text>
      ) : null}
      {outcome?.kind === 'store' ? (
        <Button
          label="Update on Play Store"
          icon="download-outline"
          size="sm"
          onPress={() => {
            openStore().catch((error: unknown) => {
              notify.error('Could not open the Play Store', toUserMessage(error));
            });
          }}
        />
      ) : (
        <Button
          label="Check for updates"
          icon="refresh-outline"
          variant="secondary"
          size="sm"
          loading={checking}
          disabled={checking || outcome?.kind === 'restarting'}
          onPress={() => void onCheck()}
        />
      )}
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      marginBottom: spacing.lg,
      gap: spacing.sm,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    label: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    value: {
      flex: 1,
      minWidth: 0,
      textAlign: 'right',
      fontFamily: fonts.body,
      fontSize: typeScale.body,
      color: c.textMuted,
    },
    outcome: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      lineHeight: 18,
      color: c.textMuted,
    },
  });
