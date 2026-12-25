import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SessionProvider, useSession } from '@/features/auth/hooks/use-session';
import { SyncBanner } from '@/features/expenses/components/SyncBanner';
import { useSyncEngine } from '@/features/expenses/hooks/use-sync-engine';
import { UpdateBanner, useUpdateBannerShown } from '@/features/update/components/UpdateBanner';
import { UpdateRequiredGate } from '@/features/update/components/UpdateRequiredGate';
import { AppUpdatesProvider } from '@/features/update/hooks/use-app-updates';
import { WEB_SHELL_MAX_WIDTH } from '@/shared/hooks/use-layout';
import { initMonitoring } from '@/shared/monitoring/sentry';
import { ConfirmHost } from '@/shared/ui/ConfirmHost';
import { HeaderBack } from '@/shared/ui/HeaderBack';
import { ToastHost } from '@/shared/ui/ToastHost';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { fonts, typeScale } from '@/theme/tokens';

initMonitoring();
SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout(): ReactNode {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  return (
    <ThemeProvider>
      <AppShell fontsLoaded={fontsLoaded} />
    </ThemeProvider>
  );
}

function AppShell({ fontsLoaded }: { fontsLoaded: boolean }): ReactNode {
  const { palette, ready: themeReady } = useTheme();
  const ready = fontsLoaded && themeReady;

  // The splash stays up until fonts and the saved theme are in, so nothing repaints after it.
  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.bg }]}>
        <ActivityIndicator color={palette.primary} size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <SessionProvider>
        <AppUpdatesProvider>
          <UpdateRequiredGate>
            <UpdateBanner />
            <SignedInSync />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: palette.bgElevated },
                headerTintColor: palette.text,
                headerTitleStyle: { fontFamily: fonts.bodyBold, fontSize: typeScale.headline },
                headerBackTitleStyle: { fontFamily: fonts.body },
                contentStyle: { backgroundColor: palette.bg },
                headerShadowVisible: false,
                headerBackVisible: false,
                headerLeft: () => <HeaderBack />,
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
              <Stack.Screen name="trip/new" options={{ title: 'New trip' }} />
              <Stack.Screen name="trip/[id]" options={{ title: 'Trip' }} />
              <Stack.Screen name="trip/edit/[id]" options={{ title: 'Edit trip' }} />
              <Stack.Screen name="trip/people/[id]" options={{ title: 'People' }} />
              <Stack.Screen name="trip/cover/[id]" options={{ title: 'Cover someone' }} />
              <Stack.Screen name="trip/table/[id]" options={{ title: 'Full table' }} />
              <Stack.Screen name="expense/new" options={{ title: 'Add expense' }} />
              <Stack.Screen name="expense/[id]" options={{ title: 'Edit expense' }} />
              <Stack.Screen name="join/[token]" options={{ title: 'Join a trip' }} />
            </Stack>
          </UpdateRequiredGate>
        </AppUpdatesProvider>
      </SessionProvider>
      <ConfirmHost />
      <ToastHost />
    </GestureHandlerRootView>
  );
}

/** Runs sync while someone is signed in, and shows changes still waiting to sync. */
function SignedInSync(): ReactNode {
  const { user } = useSession();
  const uid = user?.id ?? null;
  const updateShown = useUpdateBannerShown();
  useSyncEngine(uid);
  return <SyncBanner uid={uid} insetTop={!updateShown} />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
  },
  root: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          // Phone-width shell on desktop web; native unchanged.
          width: '100%' as const,
          maxWidth: WEB_SHELL_MAX_WIDTH,
          alignSelf: 'center' as const,
          overflow: 'hidden' as const,
        }
      : {}),
  },
});
