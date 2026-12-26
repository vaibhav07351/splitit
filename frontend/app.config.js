/**
 * Dynamic Expo config so EAS builds can inject EXPO_PUBLIC_* env.
 * Local `npx expo start` still picks up `.env` automatically.
 * Plain JS: EAS/Expo config loaders do not reliably parse app.config.ts.
 */

const easConfig = require('./eas.json');

// Invite links live on the API's own address. Android opens them in the app once
// https://<host>/.well-known/assetlinks.json names this app's signing key. Read from eas.json,
// not the environment, so a build and its later patches always agree on the native config.
const INVITE_HOST = new URL(easConfig.build.production.env.EXPO_PUBLIC_API_URL).host;

// The EAS project (expo.dev account vaibhav07351, project "splitouting"): builds and patch updates.
const EAS_PROJECT_ID = '16dd8666-4ffe-49bc-9e7f-077c1c77bac5';

module.exports = ({ config }) => ({
  ...config,
  name: 'SplitOuting',
  slug: 'splitouting',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'splitouting',
  // 'automatic' lets native pickers follow the phone; the app itself starts light and offers
  // Light / Dark / System in Settings (src/theme).
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  // Patch updates (EAS Update): JavaScript-only fixes reach installed apps without a store
  // release. The fingerprint policy gives each set of native code its own runtime version,
  // so an update is only ever sent to builds whose native code it was made for.
  runtimeVersion: { policy: 'fingerprint' },
  ...(EAS_PROJECT_ID
    ? {
        updates: {
          url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
          // Start with the copy already on the phone; a new update downloads in the background
          // and is used from the next launch, so a slow network never holds up opening the app.
          checkAutomatically: 'ON_LOAD',
          fallbackToCacheTimeout: 0,
        },
      }
    : {}),
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.vaibhav07351.splitouting',
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#0F766E',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    package: 'com.vaibhav07351.splitouting',
    // Backups would copy the session tokens to other devices (docs/security.md).
    allowBackup: false,
    predictiveBackGestureEnabled: false,
    softwareKeyboardLayoutMode: 'resize',
    permissions: [],
    // Expo's template adds these; SplitOuting draws over no other app and keeps no files.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: INVITE_HOST, pathPrefix: '/join/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  web: {
    favicon: './assets/favicon.png',
    bundler: 'metro',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-web-browser',
    // Launch screen. The options must be here: Expo ignores a top-level `splash` block, and without
    // them the build ships Expo's grid placeholder. Android shows only a 192dp circle of the image.
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 240, backgroundColor: '#F6F7F8' },
    ],
    '@react-native-google-signin/google-signin',
    'expo-secure-store',
    '@react-native-community/datetimepicker',
    // Uploads source maps during EAS builds so crash reports show real file names and lines.
    // Needs SENTRY_ORG, SENTRY_PROJECT and SENTRY_AUTH_TOKEN as EAS environment variables.
    '@sentry/react-native/expo',
    'expo-updates',
    // Portrait lock and Wi-Fi state permission imply required hardware; mark both optional so
    // Play does not restrict which devices can install the app.
    './plugins/with-optional-hardware-features',
  ],
  extra: {
    ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    EXPO_PUBLIC_WEB_ORIGIN: process.env.EXPO_PUBLIC_WEB_ORIGIN,
    EXPO_PUBLIC_USE_LOCAL_DATA: process.env.EXPO_PUBLIC_USE_LOCAL_DATA,
  },
});
