import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppUpdates, type UpdateNotice } from '@/features/update/hooks/use-app-updates';
import { toUserMessage } from '@/shared/errors/app-error';
import { notify } from '@/shared/ui/notify';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, spacing, typeScale, type Palette } from '@/theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

function noticeText(notice: NonNullable<UpdateNotice>): { icon: IconName; text: string } {
  switch (notice.kind) {
    case 'critical-installing':
      return { icon: 'refresh-outline', text: 'Installing an important fix...' };
    case 'critical-waiting':
      return {
        icon: 'alert-circle-outline',
        text: 'Important fix ready. It installs when you leave this game.',
      };
    case 'patch-ready':
      return { icon: 'sparkles-outline', text: 'Update ready. Restart to apply.' };
    case 'store-available':
      return { icon: 'download-outline', text: `SplitOuting ${notice.latest} is available.` };
  }
}

/**
 * Slim notice at the very top of the app about updates: a critical fix installing, a patch
 * ready to apply on restart, or a newer version on the Play Store. Same look as SyncBanner.
 */
export function UpdateBanner(): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { notice, restartNow, dismissNotice, openStore } = useAppUpdates();
  const [busy, setBusy] = useState(false);

  if (!notice) {
    return null;
  }
  const { icon, text } = noticeText(notice);
  const critical = notice.kind === 'critical-installing' || notice.kind === 'critical-waiting';

  async function run(work: () => Promise<void>, failure: string): Promise<void> {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      notify.error(failure, toUserMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 6 },
        { borderBottomColor: critical ? palette.warning : palette.primary },
      ]}
      accessibilityRole="alert"
    >
      <Ionicons name={icon} size={16} color={critical ? palette.warning : palette.primary} />
      <Text style={styles.text}>{text}</Text>
      {notice.kind === 'critical-waiting' || notice.kind === 'patch-ready' ? (
        <BannerAction
          label="Restart"
          disabled={busy}
          onPress={() => run(restartNow, 'Could not restart')}
        />
      ) : null}
      {notice.kind === 'store-available' ? (
        <BannerAction
          label="Update"
          disabled={busy}
          onPress={() => run(openStore, 'Could not open the Play Store')}
        />
      ) : null}
      {notice.kind === 'patch-ready' || notice.kind === 'store-available' ? (
        <BannerAction
          label="Later"
          disabled={busy}
          onPress={() => run(dismissNotice, 'Could not hide this')}
        />
      ) : null}
    </View>
  );
}

/** True while UpdateBanner shows, so SyncBanner below it skips the status bar padding. */
export function useUpdateBannerShown(): boolean {
  return useAppUpdates().notice !== null;
}

function BannerAction(props: {
  label: string;
  disabled: boolean;
  onPress: () => Promise<void>;
}): ReactNode {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      hitSlop={6}
      onPress={() => void props.onPress()}
      style={({ pressed }) => [styles.action, (pressed || props.disabled) && styles.actionDimmed]}
    >
      <Text style={styles.actionText}>{props.label}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: c.bgElevated,
      borderBottomWidth: 1,
    },
    text: {
      flex: 1,
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.caption,
      lineHeight: 16,
      color: c.text,
    },
    action: {
      minHeight: 32,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
    },
    actionDimmed: {
      opacity: 0.5,
    },
    actionText: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.small,
      color: c.text,
      textDecorationLine: 'underline',
    },
  });
