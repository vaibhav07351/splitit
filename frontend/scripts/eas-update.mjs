/**
 * Publish a patch update (EAS Update) to one channel, then upload its source maps to Sentry.
 *
 *   npm run update:preview -- "Fix the split rounding"
 *   npm run update:prod -- "Fix the split rounding"
 *   npm run update:prod -- --critical "Fix expenses lost on sync"
 *
 * --critical: after publishing, prints the CRITICAL_UPDATE_AFTER line to set on the server.
 * Phones running older code then install this patch at once instead of on their next launch.
 * (The flag lives on the server, not in app.config: app.config is part of the fingerprint, so
 * changing it would stop the patch reaching any installed build.)
 *
 * `eas update` bundles with this computer's environment, not the build profile's env in
 * eas.json. So the EXPO_PUBLIC_* values of the matching eas.json profile are read here and
 * pinned: a patch can never ship pointing at local data or a test server.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const channel = process.argv[2];
const rest = process.argv.slice(3);
const critical = rest.includes('--critical');
// Characters a Windows shell would treat as syntax are dropped from the message.
const message = rest
  .filter((part) => part !== '--critical')
  .join(' ')
  .replace(/["%^&|<>]/g, '')
  .trim();
const onWindows = process.platform === 'win32';
if (!['preview', 'production'].includes(channel) || !message) {
  console.error(
    'Usage: node scripts/eas-update.mjs <preview|production> [--critical] "<what changed>"',
  );
  process.exit(2);
}

// A fixed path next to this script, not user input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const easConfig = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
const profile = channel === 'production' ? easConfig.build?.production : easConfig.build?.preview;
const profileEnv = profile?.env ?? {};
const pinned = Object.fromEntries(
  Object.entries(profileEnv).filter(([key]) => key.startsWith('EXPO_PUBLIC_')),
);
if (!pinned.EXPO_PUBLIC_API_URL) {
  console.error(`eas.json build.${channel}.env has no EXPO_PUBLIC_API_URL: refusing to publish.`);
  process.exit(2);
}
const env = { ...process.env, ...pinned };

function run(command, args) {
  // npx is a .cmd file on Windows, which Node only starts through a shell.
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell: onWindows });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

// Taken before publishing, so the patch is always created after this time.
const publishedAfter = new Date().toISOString();

run('npx', [
  'eas',
  'update',
  '--channel',
  channel,
  '--message',
  onWindows ? `"${message}"` : message,
]);
if (process.env.SENTRY_AUTH_TOKEN) {
  run('npx', ['sentry-expo-upload-sourcemaps', 'dist']);
} else {
  console.warn('SENTRY_AUTH_TOKEN is not set: source maps were not uploaded to Sentry.');
}
if (critical) {
  console.log('');
  console.log('Critical patch published. To make phones install it now, set on the server:');
  console.log(`  CRITICAL_UPDATE_AFTER=${publishedAfter}`);
  console.log('then restart the API container. Phones pick it up on their next open.');
}
