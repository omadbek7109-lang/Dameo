import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readString, writeString } from '../services/localStore.ts';
import { setTelegramColors } from '../services/telegram.ts';

export type Theme = 'light' | 'dark';
interface ThemeCtx {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggle: () => void;
}
const Ctx = createContext<ThemeCtx | null>(null);

/** DAMEO is night-only now: the winter / night interface is drawn for a dark page, a light one looked broken.
 * The old 'light' choice saved on a phone is ignored (and overwritten). */
function initialTheme(): Theme {
  if (readString('dameo.theme') !== 'dark') writeString('dameo.theme', 'dark');
  return 'dark';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(initialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    setTelegramColors(theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#08061a' : '#f4f1fc');
  }, [theme]);

  // kept for old callers: always night
  const setTheme = useCallback((_t: Theme) => setThemeState('dark'), []);
  const toggle = useCallback(() => setThemeState('dark'), []);
  const value = useMemo(() => ({ theme, setTheme, toggle }), [theme, setTheme, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
