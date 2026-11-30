import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { checkServer, isVersionAtLeast, ServerCheckFailure } from '@/api/server';
import { Button } from '@/components/ui/Button';
import { Card, Divider, ListRow, Section } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { normalizeServerUrl } from '@/lib/url';
import { useServers } from '@/stores/servers';
import { switchServer } from '@/stores/session';

export default function ServerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const servers = useServers((s) => s.servers);
  const removeServer = useServers((s) => s.remove);
  const [input, setInput] = useState(env.lockedServerUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async (raw: string) => {
    if (busy) return;
    setError(null);
    const parsed = normalizeServerUrl(raw, env.allowInsecureHttp);
    if (!parsed.ok) {
      setError(t(`server.errors.${parsed.error}`));
      return;
    }
    setBusy(true);
    try {
      const config = await checkServer(parsed.url);
      if (!isVersionAtLeast(env.appVersion, config.min_app_version)) {
        setError(t('server.errors.update_required', { version: config.min_app_version }));
        return;
      }
      await switchServer(parsed.url, config);
      router.replace('/login');
    } catch (e) {
      if (e instanceof ServerCheckFailure) setError(t(`server.errors.${e.reason}`));
      else {
        logger.error('server check failed', e);
        setError(t('server.errors.unreachable'));
      }
    } finally {
      setBusy(false);
    }
  };

  // White-label builds locked to one server skip this screen (state is only set asynchronously).
  useEffect(() => {
    if (!env.lockedServerUrl) return;
    const parsed = normalizeServerUrl(env.lockedServerUrl, env.allowInsecureHttp);
    if (!parsed.ok) return;
    let active = true;
    checkServer(parsed.url)
      .then(async (config) => {
        if (!active) return;
        await switchServer(parsed.url, config);
        router.replace('/login');
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(t(`server.errors.${e instanceof ServerCheckFailure ? e.reason : 'unreachable'}`));
      });
    return () => {
      active = false;
    };
  }, [router, t]);

  return (
    <Screen edges={['top', 'bottom']} keyboard>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Text variant="title" accessibilityRole="header">
          {t('server.title')}
        </Text>
        <Text tone="textMuted">{t('server.subtitle')}</Text>
      </View>

      <TextField
        testID="server-url"
        label={t('server.urlLabel')}
        placeholder={t('server.urlPlaceholder')}
        value={input}
        onChangeText={(v) => {
          setInput(v);
          setError(null);
        }}
        error={error ?? undefined}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        textContentType="URL"
        returnKeyType="go"
        onSubmitEditing={() => void connect(input)}
        editable={!env.lockedServerUrl && !busy}
      />
      <Button
        testID="server-continue"
        title={busy ? t('server.checking') : t('server.connect')}
        onPress={() => void connect(input)}
        loading={busy}
        fullWidth
      />

      {!env.lockedServerUrl && servers.length > 0 ? (
        <Section title={t('server.recent')}>
          <Card padded={false}>
            {servers.map((s, i) => (
              <View key={s.origin}>
                {i > 0 ? <Divider inset={16} /> : null}
                <ListRow
                  icon="dns"
                  title={s.config.branding.app_title ?? s.origin.replace(/^https?:\/\//, '')}
                  subtitle={s.origin}
                  onPress={() => void connect(s.origin)}
                  right={
                    <Button
                      title={t('server.remove')}
                      variant="ghost"
                      onPress={() => removeServer(s.origin)}
                    />
                  }
                  chevron={false}
                />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
