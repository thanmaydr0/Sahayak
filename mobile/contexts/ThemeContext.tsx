import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { darkPalette, lightPalette, type ThemeColors } from '@/constants/theme';

export type ThemePreference = 'system' | 'light' | 'dark';

type ThemeContextValue = {
  mode: ThemePreference;
  resolved: 'light' | 'dark';
  isDark: boolean;
  colors: ThemeColors;
  setMode: (next: ThemePreference) => void;
  toggleTheme: () => void;
};

const STORAGE_KEY = 'sahayak_theme_preference_v1';

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  resolved: 'light',
  isDark: false,
  colors: lightPalette,
  setMode: () => {},
  toggleTheme: () => {},
});

const isWebServer = Platform.OS === 'web' && typeof window === 'undefined';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemePreference>('system');

  useEffect(() => {
    if (isWebServer) return;
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setModeState(saved);
        }
      })
      .catch(() => {
        // Ignore storage errors and stick to system theme.
      });
    return () => { active = false; };
  }, []);

  const setMode = useCallback((next: ThemePreference) => {
    setModeState(next);
    if (!isWebServer) {
      AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {
        // Ignore persistence failure.
      });
    }
  }, []);

  const resolved: 'light' | 'dark' = mode === 'system'
    ? (systemScheme === 'dark' ? 'dark' : 'light')
    : mode;

  const isDark = resolved === 'dark';

  const toggleTheme = useCallback(() => {
    setMode(isDark ? 'light' : 'dark');
  }, [isDark, setMode]);

  const value = useMemo<ThemeContextValue>(() => ({
    mode,
    resolved,
    isDark,
    colors: isDark ? darkPalette : lightPalette,
    setMode,
    toggleTheme,
  }), [isDark, mode, resolved, setMode, toggleTheme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
