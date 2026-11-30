import { createContext, use, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { env } from '@/lib/env';
import { usePreferences } from '@/stores/preferences';
import { useServers } from '@/stores/servers';
import {
  buildPalette,
  getAccents,
  isValidHex,
  radius,
  spacing,
  typography,
  type Accents,
  type Palette,
} from './tokens';

export interface Theme {
  scheme: 'light' | 'dark';
  colors: Palette;
  accents: Accents;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
}

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const mode = usePreferences((s) => s.themeMode);
  const serverColor = useServers(
    (s) => s.servers.find((p) => p.origin === s.activeOrigin)?.config.branding.primary_color,
  );

  const scheme: 'light' | 'dark' =
    mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  // A server-set brand colour is used in both modes; otherwise the client's light/dark pair.
  const brand = isValidHex(serverColor) ? serverColor : env.primaryColor;
  const brandDark = isValidHex(serverColor) ? undefined : env.primaryColorDark;

  const theme = useMemo<Theme>(
    () => ({
      scheme,
      colors: buildPalette(scheme, brand, brandDark),
      accents: getAccents(scheme),
      spacing,
      radius,
      typography,
    }),
    [scheme, brand, brandDark],
  );
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

export function useTheme(): Theme {
  const t = use(ThemeContext);
  if (!t) throw new Error('useTheme must be used inside <ThemeProvider>');
  return t;
}
