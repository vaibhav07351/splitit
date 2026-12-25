import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppUpdates } from '@/features/update/hooks/use-app-updates';
import { toUserMessage } from '@/shared/errors/app-error';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Button } from '@/shared/ui/Button';
import { notify } from '@/shared/ui/notify';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing, type Palette } from '@/theme/tokens';

/**
 * Shows "Update required" instead of the app when the server no longer supports this build
 * (GET /v1/config minVersion). AppUpdatesProvider checks at start and on every return to the app.
 */
export function UpdateRequiredGate({ children }: { children: ReactNode }): ReactNode {
  const { store, openStore } = useAppUpdates();
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);

  if (store.kind !== 'required') {
    return children;
  }
  return (
    <View style={styles.root}>
      <BrandMark size={40} />
      <Text style={typography.title}>Update required</Text>
      <Text style={[typography.subtitle, styles.body]}>
        This version of SplitOuting is too old to sync. Update from the Play Store to keep your
        group expenses in step.
      </Text>
      <Button
        label="Open Play Store"
        icon="download-outline"
        onPress={() => {
          openStore().catch((error: unknown) => {
            notify.error('Could not open the Play Store', toUserMessage(error));
          });
        }}
      />
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      padding: spacing.xl,
      backgroundColor: c.bg,
    },
    body: {
      textAlign: 'center',
    },
  });
