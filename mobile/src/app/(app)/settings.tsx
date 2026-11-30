import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { getConnection, hasConnection } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { confirmAsync } from '@/lib/dialogs';
import { env } from '@/lib/env';
import { usePreferences, type ThemeMode } from '@/stores/preferences';
import { useServers } from '@/stores/servers';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const THEME_MODES: { mode: ThemeMode; icon: IconName }[] = [
  { mode: 'light', icon: 'light-mode' },
  { mode: 'dark', icon: 'dark-mode' },
  { mode: 'system', icon: 'smartphone' },
];

function Row({
  icon,
  title,
  value,
  onPress,
  muted,
}: {
  icon: IconName;
  title: string;
  value?: string;
  onPress?: () => void;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[title, value].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.surfaceAlt : 'transparent', opacity: muted ? 0.6 : 1 },
      ]}>
      <Icon name={icon} tone="textMuted" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        {value ? (
          <Text variant="caption" tone="textMuted" numberOfLines={2}>
            {value}
          </Text>
        ) : null}
      </View>
      {onPress ? <Icon name="chevron-right" tone="textMuted" size={20} /> : null}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const ctx = useSession((s) => s.context);
  const company = useSession((s) => s.company);
  const signOut = useSession((s) => s.signOut);
  const themeMode = usePreferences((s) => s.themeMode);
  const setThemeMode = usePreferences((s) => s.setThemeMode);
  const [signingOut, setSigningOut] = useState(false);
  const privacyUrl = useServers(
    (s) => s.servers.find((p) => p.origin === s.activeOrigin)?.config.privacy_policy_url,
  );
  const host = hasConnection() ? getConnection().origin.replace(/^https?:\/\//, '') : '';

  const confirmSignOut = async () => {
    const ok = await confirmAsync({
      title: t('more.signOut'),
      message: t('more.signOutConfirm', { server: host }),
      okText: t('more.signOut'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setSigningOut(true);
    void signOut('user').finally(() => setSigningOut(false));
  };

  const multiCompany = (ctx?.companies.length ?? 0) > 1;

  return (
    <Screen edges={['bottom']} contentStyle={{ gap: spacing.section }}>
      <View style={{ gap: spacing.sm }}>
        <Text variant="label" tone="textMuted">
          {t('settings.appearance')}
        </Text>
        <View
          style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}
          accessibilityRole="radiogroup">
          {THEME_MODES.map(({ mode, icon }) => {
            const selected = themeMode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => setThemeMode(mode)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t(`more.theme.${mode}`)}
                style={[
                  styles.segmentItem,
                  {
                    borderRadius: radius.sm,
                    backgroundColor: selected ? colors.background : 'transparent',
                  },
                ]}>
                <Icon name={icon} size={18} tone={selected ? 'primary' : 'textMuted'} />
                <Text variant="label" tone={selected ? 'primary' : 'textMuted'}>
                  {t(`more.theme.${mode}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View>
        <Row
          icon="translate"
          title={t('settings.language')}
          value={`English · ${t('settings.languageSoon')}`}
        />
        <Divider inset={40} />
        <Row
          icon="business"
          title={t('settings.company')}
          value={company ?? '—'}
          onPress={multiCompany ? () => router.push('/company') : undefined}
        />
        <Divider inset={40} />
        <Row icon="dns" title={t('settings.server')} value={host} />
        <Divider inset={40} />
        <Row icon="cloud-off" title={t('settings.offline')} value={t('common.comingSoon')} muted />
        <Divider inset={40} />
        <Row
          icon="fingerprint"
          title={t('settings.biometric')}
          value={t('common.comingSoon')}
          muted
        />
        <Divider inset={40} />
        <Row
          icon="info-outline"
          title={t('more.appVersion')}
          value={`${env.appVersion} (${env.appEnv})`}
        />
        {privacyUrl?.startsWith('https://') ? (
          <>
            <Divider inset={40} />
            <Row
              icon="verified-user"
              title={t('more.privacyPolicy')}
              onPress={() => void Linking.openURL(privacyUrl)}
            />
          </>
        ) : null}
      </View>

      <Button
        title={t('more.signOut')}
        icon="logout"
        variant="danger"
        onPress={() => void confirmSignOut()}
        loading={signingOut}
        fullWidth
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8 },
  segment: { flexDirection: 'row', gap: 4, padding: 4 },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
  },
});
