import { Image } from 'expo-image';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { checkServer, isVersionAtLeast, ServerCheckFailure } from '@/api/server';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Layout';
import { Icon } from '@/components/ui/Icon';
import { Logo } from '@/components/ui/Logo';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { useServers } from '@/stores/servers';
import { getRedirectUri, SignInError, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { spacing } = useTheme();
  const errorMessage = useErrorMessage();
  const server = useServers((s) => s.servers.find((p) => p.origin === s.activeOrigin) ?? null);
  const upsert = useServers((s) => s.upsert);
  const signIn = useSession((s) => s.signIn);
  const lastReason = useSession((s) => s.lastSignOutReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    lastReason === 'expired' ? t('login.sessionExpired') : null,
  );
  const [blocked, setBlocked] = useState<string | null>(null);

  // Re-check server config in the background (picks up admin changes, version gates).
  useEffect(() => {
    if (!server) return;
    let active = true;
    checkServer(server.origin)
      .then((cfg) => {
        if (!active) return;
        upsert(server.origin, cfg);
        setBlocked(
          isVersionAtLeast(env.appVersion, cfg.min_app_version)
            ? null
            : t('server.errors.update_required', { version: cfg.min_app_version }),
        );
      })
      .catch((e: unknown) => {
        if (!active) return;
        if (e instanceof ServerCheckFailure && e.reason !== 'unreachable') {
          setBlocked(t(`server.errors.${e.reason}`));
        }
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server?.origin]);

  if (!server) return <Redirect href="/server" />;

  const onSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn();
      // Navigation happens automatically: the protected (app) group becomes available.
    } catch (e) {
      if (e instanceof SignInError) {
        if (e.reason !== 'cancelled') logger.warn('sign-in failed', { reason: e.reason });
        setError(t(`login.errors.${e.reason}`, { uri: getRedirectUri() }));
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const title = server.config.branding.app_title ?? env.brandName;
  const host = server.origin.replace(/^https?:\/\//, '');

  return (
    <Screen edges={['top', 'bottom']} contentStyle={{ flexGrow: 1, justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        {server.config.branding.logo_url ? (
          <Image
            source={{ uri: server.config.branding.logo_url }}
            style={{ width: 96, height: 96 }}
            contentFit="contain"
            accessibilityLabel={title}
          />
        ) : (
          <Logo width={180} />
        )}
        <Text variant="title" align="center" accessibilityRole="header">
          {title}
        </Text>
      </View>

      <Card>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
          <Icon
            name={server.origin.startsWith('https') ? 'lock' : 'warning-amber'}
            tone={server.origin.startsWith('https') ? 'success' : 'warning'}
            size={16}
          />
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {host}
          </Text>
        </View>
      </Card>

      {blocked ? (
        <Text tone="danger" align="center" accessibilityLiveRegion="polite">
          {blocked}
        </Text>
      ) : null}
      {error ? (
        <Text tone="danger" align="center" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Button
        testID="sign-in"
        title={busy ? t('login.signingIn') : t('login.signIn')}
        icon="login"
        onPress={() => void onSignIn()}
        loading={busy}
        disabled={!!blocked}
        fullWidth
      />
      <Text variant="caption" tone="textMuted" align="center">
        {t('login.secureNote')}
      </Text>
      {!env.lockedServerUrl ? (
        <Button
          title={t('login.changeServer')}
          variant="ghost"
          onPress={() => router.push('/server')}
        />
      ) : null}
    </Screen>
  );
}
