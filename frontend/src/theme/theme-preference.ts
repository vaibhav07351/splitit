import type { ThemeId } from '@/theme/palettes';

/**
 * What the person chose in Settings > Appearance. The app is light unless they opt into dark,
 * whatever the phone is set to; 'system' follows the phone.
 */
export type ThemeMode = 'light' | 'dark' | 'system';

export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];

export const DEFAULT_THEME_MODE: ThemeMode = 'light';

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (THEME_MODES as readonly string[]).includes(value);
}

/** The saved mode, or the default (light) when nothing valid was saved. */
export function modeFromSaved(saved: string | null): ThemeMode {
  return isThemeMode(saved) ? saved : DEFAULT_THEME_MODE;
}

/** The palette to paint. `systemScheme` is the phone's setting (null when unknown). */
export function resolveThemeId(mode: ThemeMode, systemScheme: string | null | undefined): ThemeId {
  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  return isDark ? 'dark' : 'light';
}
