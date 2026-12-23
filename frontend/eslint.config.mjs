import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import security from 'eslint-plugin-security';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Architecture boundaries (docs/engineering-standards.md section 4).
 * Rules are generated per feature folder, and wildcards cover features created later.
 * ESLint flat config: for one file, the LAST matching block's rule wins, so every block lists
 * its complete set of restrictions.
 */
const FEATURES = readdirSync(join(dirname(fileURLToPath(import.meta.url)), 'src', 'features'), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const privateOf = (feature) => [
  `@/features/${feature}/repositories/**`,
  `@/features/${feature}/**/*.adapter`,
];
const ANY_PRIVATE = ['@/features/*/repositories/**', '@/features/**/*.adapter'];
const ANY_SERVICES = ['@/features/*/services/**'];

const OTHER_PRIVATE = (feature) => ({
  group: FEATURES.filter((f) => f !== feature).flatMap(privateOf),
  message: "Another feature's repositories and adapters are private: use its services/.",
});
const NO_IO_IN_UI = {
  group: [...ANY_PRIVATE, ...ANY_SERVICES, '@/shared/api/**', '@/shared/storage/**'],
  message: 'Screens and components get data through hooks (docs/engineering-standards.md 4).',
};
const NO_IO_IN_HOOKS = {
  group: [...ANY_PRIVATE, '@/shared/api/**', '@/shared/storage/**'],
  message: 'Hooks call services, never repositories, adapters or storage directly.',
};
const NO_UI_IN_SERVICES = {
  group: ['react', 'react-native', '@/shared/ui/**', '@/theme/**'],
  message: 'Services hold rules and orchestration, not UI.',
};
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

const ts = (glob) => [`${glob}/**/*.ts`, `${glob}/**/*.tsx`];

const boundaryConfigs = [
  {
    files: [...ts('src/shared'), ...ts('src/theme')],
    rules: restrict({
      group: ['@/features/**', '@/app/**'],
      message: 'shared/ and theme/ are generic: they must not import features or routes.',
    }),
  },
  {
    files: ts('src/app'),
    rules: restrict({
      group: [...ANY_PRIVATE, ...ANY_SERVICES],
      message: 'Routes stay thin: render feature screens, no services or repositories.',
    }),
  },
  // Wildcard fallbacks: cover a feature folder before it is first listed (the generated
  // per-feature blocks below come later, so for known features they win with the full set).
  {
    files: [...ts('src/features/*/components'), ...ts('src/features/*/screens')],
    rules: restrict(NO_IO_IN_UI),
  },
  { files: ts('src/features/*/hooks'), rules: restrict(NO_IO_IN_HOOKS) },
  {
    files: ts('src/features/*/services'),
    ignores: ['**/*.test.ts'],
    rules: restrict(NO_UI_IN_SERVICES),
  },
  ...FEATURES.flatMap((feature) => [
    {
      files: ts(`src/features/${feature}`),
      rules: restrict(OTHER_PRIVATE(feature)),
    },
    {
      files: [
        ...ts(`src/features/${feature}/components`),
        ...ts(`src/features/${feature}/screens`),
      ],
      rules: restrict(NO_IO_IN_UI),
    },
    {
      files: ts(`src/features/${feature}/hooks`),
      rules: restrict(NO_IO_IN_HOOKS),
    },
    {
      files: ts(`src/features/${feature}/services`),
      ignores: ['**/*.test.ts'],
      rules: restrict(OTHER_PRIVATE(feature), NO_UI_IN_SERVICES),
    },
  ]),
];

export default [
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      'dist/**',
      'dist-web/**',
      'app.config.js',
      'plugins/**',
      'babel.config.js',
      'metro.config.js',
    ],
  },
  js.configs.recommended,
  // Security lint (docs/security.md): unsafe regex, eval-like calls, timing attacks.
  security.configs.recommended,
  {
    // Node scripts run with `node`, not in the app.
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', URL: 'readonly' },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        __DEV__: 'readonly',
        console: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        React: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      react,
      'react-hooks': reactHooks,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      ...prettier.rules,
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'react/react-in-jsx-scope': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-undef': 'off',
      // Logging goes through shared/logging/logger (redaction, Sentry); no stray console calls.
      'no-console': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // Flags every obj[key] lookup; in this strict-TS codebase keys are typed unions, so it is
      // all noise. Untyped external input is parsed with zod before any lookup instead.
      'security/detect-object-injection': 'off',
    },
  },
  ...boundaryConfigs,
];
