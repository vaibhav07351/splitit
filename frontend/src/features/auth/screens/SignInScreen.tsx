import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useGoogleSignIn } from '@/features/auth/hooks/use-google-sign-in';
import { useSession } from '@/features/auth/hooks/use-session';
import { toUserMessage } from '@/shared/errors/app-error';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Button } from '@/shared/ui/Button';
import { notify } from '@/shared/ui/notify';
import { PrivacyPolicyLink } from '@/shared/ui/PrivacyPolicyLink';
import { Screen } from '@/shared/ui/Screen';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

const POINTS: readonly { icon: IconName; text: string }[] = [
  { icon: 'eye-outline', text: 'Every group expense in full, even the ones you were not in' },
  { icon: 'pie-chart-outline', text: 'What the trip really cost you, by category' },
  { icon: 'swap-horizontal-outline', text: 'The fewest payments to settle up' },
];

/** First screen for someone signed out: what SplitOuting does, and one way in. */
export function SignInScreen(): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const palette = usePalette();
  const google = useGoogleSignIn();
  const { signIn } = useSession();
  const [busy, setBusy] = useState(false);

  async function onContinue(): Promise<void> {
    try {
      // The account picker opens first; "busy" starts only once a token is back.
      const idToken = await google.promptIdToken();
      if (!idToken) {
        return;
      }
      setBusy(true);
      await signIn(idToken);
    } catch (error) {
      notify.error("Couldn't sign in", toUserMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button
            label="Continue with Google"
            icon="logo-google"
            loading={busy}
            disabled={!google.ready || busy}
            onPress={() => void onContinue()}
          />
          <Text style={[typography.caption, styles.legal]}>
            We use your Google name, email and photo to sign you in and show you to your group.
          </Text>
          <PrivacyPolicyLink />
        </View>
      }
    >
      <View style={styles.hero}>
        <BrandMark size={44} />
        <Text style={[styles.headline]}>Split the bill, and see where the money went.</Text>
      </View>
      <View style={styles.points}>
        {POINTS.map((point) => (
          <View key={point.text} style={styles.point}>
            <View style={styles.iconWrap}>
              <Ionicons name={point.icon} size={20} color={palette.primary} />
            </View>
            <Text style={[typography.body, styles.pointText]}>{point.text}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    hero: {
      paddingTop: spacing.xxl,
      gap: spacing.md,
    },
    headline: {
      fontFamily: fonts.display,
      fontSize: typeScale.displayLarge,
      lineHeight: 34,
      color: c.text,
      letterSpacing: -0.4,
    },
    points: {
      marginTop: spacing.xl,
      gap: spacing.md,
    },
    point: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: radii.sm,
      backgroundColor: c.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pointText: {
      flex: 1,
    },
    footer: {
      gap: spacing.sm,
    },
    legal: {
      textAlign: 'center',
    },
  });
