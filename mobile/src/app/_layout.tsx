import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  useFonts,
} from '@expo-google-fonts/figtree';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavThemeProvider,
  SplashScreen,
  Stack,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { useEffect, useMemo, useState } from 'react';

import { initI18n } from '@/i18n';
import { logger } from '@/lib/logger';
import { queryClient, wireQueryClientToDevice } from '@/providers/queryClient';
import { usePreferences } from '@/stores/preferences';
import { useServers } from '@/stores/servers';
import { useSession } from '@/stores/session';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

// Browser preview: if this window is the OAuth popup, hand the result to the opener and close.
if (Platform.OS === 'web') WebBrowser.maybeCompleteAuthSession();
void SplashScreen.preventAutoHideAsync();
initI18n();
wireQueryClientToDevice();

function waitForHydration(store: {
  persist: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void };
}) {
  return new Promise<void>((resolve) => {
    if (store.persist.hasHydrated()) return resolve();
    const unsub = store.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

function useBootstrap() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await Promise.all([
          waitForHydration(useServers),
          waitForHydration(useSession),
          waitForHydration(usePreferences),
        ]);
        const lang = usePreferences.getState().language;
        if (lang) void (await import('@/i18n')).default.changeLanguage(lang);
        await useSession.getState().bootstrap();
      } catch (e) {
        logger.error('bootstrap failed', e);
        useSession.setState({ status: 'signedOut' });
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}

function RootNavigator() {
  const status = useSession((s) => s.status);
  const theme = useTheme();
  const navTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.border,
      },
    };
  }, [theme]);

  useEffect(() => {
    if (status !== 'booting') SplashScreen.hide();
  }, [status]);

  if (status === 'booting') return null;

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        {/* redirectTo targets real URLs; without it the web build lands on "/(auth)". */}
        <Stack.Protected guard={status === 'signedIn'} redirectTo="/login">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={status !== 'signedIn'} redirectTo="/">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Screen name="oauth/callback" />
      </Stack>
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const ready = useBootstrap();
  // Design spec fonts; on a load error we continue with system fonts rather than block start-up.
  const [fontsLoaded, fontError] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    IBMPlexMono_500Medium,
  });
  const fontsReady = fontsLoaded || !!fontError;
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>{ready && fontsReady ? <RootNavigator /> : null}</ThemeProvider>
    </QueryClientProvider>
  );
}
