/**
 * Build the web app and publish it on EAS Hosting (splitouting.expo.app).
 *
 *   node scripts/web-deploy.mjs          a preview at its own address, to check first (sign-in and
 *                                        the API work only from the public address)
 *   node scripts/web-deploy.mjs --prod   the public address
 *
 * There is no npm script for this on purpose: package.json scripts are part of the app's
 * fingerprint, so adding one would stop patch updates reaching the installed Android builds.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const DEV_DOMAIN = 'splitouting';
const OUT_DIR = 'dist-web';
const onWindows = process.platform === 'win32';

// Fixed paths next to this script, not user input.
/* eslint-disable security/detect-non-literal-fs-filename */
const easConfig = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
const productionEnv = easConfig.build.production.env;
const apiOrigin = new URL(productionEnv.EXPO_PUBLIC_API_URL).origin;
// Pinned, so the public site never ships pointing at local data or a test server.
const env = {
  ...process.env,
  ...productionEnv,
  EXPO_PUBLIC_WEB_ORIGIN: `https://${DEV_DOMAIN}.expo.app`,
};

// The session is kept in browser storage, so only our own scripts may run, and only our API may
// be called. react-native-web writes its styles inline; profile pictures come from Google.
const headers = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
};

function run(command, args) {
  // npx and eas are .cmd files on Windows, which Node only starts through a shell.
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell: onWindows });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('npx', ['expo', 'export', '--platform', 'web', '--output-dir', OUT_DIR]);
// EAS Hosting reads response headers from this file.
writeFileSync(
  new URL(`../${OUT_DIR}/_expo/routes.json`, import.meta.url),
  JSON.stringify({ headers, apiRoutes: [], htmlRoutes: [], notFoundRoutes: [], redirects: [] }),
);
// The global eas: `npx eas` can pick up an older copy that has no --dev-domain, which makes sure
// the address is this one or the command fails.
run('eas', [
  'deploy',
  '--non-interactive',
  '--export-dir',
  OUT_DIR,
  '--dev-domain',
  DEV_DOMAIN,
  ...(process.argv.includes('--prod') ? ['--prod'] : []),
]);
