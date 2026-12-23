import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform, useColorScheme } from 'react-native';

import { readPreference, writePreference } from '@/shared/storage/preferences';
import { PALETTES, type Palette, type ThemeId } from '@/theme/palettes';
import {
  DEFAULT_THEME_MODE,
  modeFromSaved,
  resolveThemeId,
  type ThemeMode,
} from '@/theme/theme-preference';

const MODE_PREF_KEY = 'themeMode';

interface ThemeState {
  palette: Palette;
  /** The palette in use right now (after resolving 'system'). */
  themeId: ThemeId;
  mode: ThemeMode;
  /** False until the saved choice is read, so the app never flashes the wrong theme. */
  ready: boolean;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

/** Paint the web document behind the app so overscroll and the desktop gutter match the theme. */
function paintWebDocument(palette: Palette): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return;
  }
  document.documentElement.style.backgroundColor = palette.bg;
  document.body.style.backgroundColor = palette.bg;
  document.documentElement.style.colorScheme = palette.isDark ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }): ReactNode {
  const [mode, setModeState] = useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [ready, setReady] = useState(false);
  const systemScheme = useColorScheme();

  useEffect(() => {
    let cancelled = false;
    void readPreference(MODE_PREF_KEY).then((saved) => {
      if (!cancelled) {
        setModeState(modeFromSaved(saved));
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const themeId = resolveThemeId(mode, systemScheme);
  const palette = PALETTES[themeId];

  useEffect(() => {
    paintWebDocument(palette);
  }, [palette]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void writePreference(MODE_PREF_KEY, next);
  }, []);

  const value = useMemo(
    () => ({ palette, themeId, mode, ready, setMode }),
    [palette, themeId, mode, ready, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}

export function usePalette(): Palette {
  return useTheme().palette;
}

/**
 * Themed styles. Pass a module-level factory, e.g.
 *   const makeStyles = (c: Palette) => StyleSheet.create({ ... });
 *   const styles = useStyles(makeStyles);
 * Styles are rebuilt only when the palette changes.
 */
export function useStyles<T>(factory: (palette: Palette) => T): T {
  const palette = usePalette();
  return useMemo(() => factory(palette), [factory, palette]);
}
