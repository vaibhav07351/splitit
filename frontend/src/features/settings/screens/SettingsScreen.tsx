import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { CheckForUpdatesCard } from '@/features/update/components/CheckForUpdatesCard';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { PrivacyPolicyLink } from '@/shared/ui/PrivacyPolicyLink';
import { Card } from '@/shared/ui/Card';
import { notify } from '@/shared/ui/notify';
import { confirmAction } from '@/shared/utils/confirm';
import { Screen } from '@/shared/ui/Screen';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { useStyles, useTheme } from '@/theme/ThemeProvider';
import { THEME_MODE_LABELS, THEME_MODES, type ThemeMode } from '@/theme/theme-preference';
import { makeTypography, spacing } from '@/theme/tokens';

const MODE_ITEMS = THEME_MODES.map((key) => ({ key, label: THEME_MODE_LABELS[key] }));

const MODE_HINTS: Record<ThemeMode, string> = {
  light: 'Always light, whatever your phone is set to.',
  dark: 'Always dark, whatever your phone is set to.',
  system: 'Follows your phone: light by day, dark when the phone goes dark.',
};

/** Settings: appearance (saved on this device), app updates and the account. */
export function SettingsScreen(): ReactNode {
  const { mode, setMode } = useTheme();
  const typography = useStyles(makeTypography);
  const { user, signOut, deleteAccount } = useSession();

  async function onSignOut(): Promise<void> {
    const ok = await confirmAction(
      'Sign out?',
      'Changes not yet synced on this phone are lost when you sign out.',
      'Sign out',
    );
    if (ok) {
      await signOut();
      router.replace('/');
    }
  }

  async function onDelete(): Promise<void> {
    const ok = await confirmAction(
      'Delete your account?',
      'Your personal expenses are erased and your name is removed from shared trips. Your friends keep the trip history. This cannot be undone.',
      'Delete account',
    );
    if (!ok) {
      return;
    }
    try {
      await deleteAccount();
      router.replace('/');
    } catch (error) {
      notify.error("Couldn't delete the account", toUserMessage(error));
    }
  }

  return (
    <Screen>
      <SectionTitle title="Appearance" />
      <SegmentedTabs items={MODE_ITEMS} value={mode} onChange={setMode} />
      <Text style={[typography.caption, styles.hint]}>{MODE_HINTS[mode]}</Text>

      <SectionTitle title="App" />
      <CheckForUpdatesCard />
      <PrivacyPolicyLink />

      {user ? (
        <>
          <SectionTitle title="Account" />
          <Card>
            <Text style={typography.body}>{user.displayName}</Text>
            <Text style={typography.caption}>{user.email}</Text>
            <View style={styles.accountActions}>
              <Button
                label="Sign out"
                variant="secondary"
                size="sm"
                onPress={() => void onSignOut()}
              />
              <Button
                label="Delete account"
                variant="danger"
                size="sm"
                onPress={() => void onDelete()}
              />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  accountActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
