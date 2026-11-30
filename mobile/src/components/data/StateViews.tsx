import { useNetInfo } from '@react-native-community/netinfo';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { useTheme } from '@/theme/ThemeProvider';
import { toAppError } from '@/api/errors';

export function EmptyView({
  title,
  icon = 'inbox',
  action,
}: {
  title: string;
  icon?: IconName;
  action?: React.ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <View
      style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]}
      accessibilityRole="summary">
      <Icon name={icon} size={40} tone="textMuted" />
      <Text tone="textMuted" align="center">
        {title}
      </Text>
      {action}
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const message = useErrorMessage();
  const { spacing } = useTheme();
  const kind = toAppError(error).kind;
  const icon: IconName =
    kind === 'network' ? 'cloud-off' : kind === 'permission' ? 'lock-outline' : 'error-outline';
  return (
    <View
      style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]}
      accessibilityLiveRegion="polite">
      <Icon name={icon} size={40} tone="textMuted" />
      <Text variant="bodyStrong" align="center">
        {t('errors.title')}
      </Text>
      <Text tone="textMuted" align="center">
        {message(error)}
      </Text>
      {onRetry && kind !== 'permission' ? (
        <Button title={t('common.retry')} variant="secondary" icon="refresh" onPress={onRetry} />
      ) : null}
    </View>
  );
}

/** Lightweight skeleton rows (no extra dependency). */
export function SkeletonList({ rows = 8 }: { rows?: number }) {
  const { colors, spacing, radius } = useTheme();
  const [opacity] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      style={{ opacity, padding: spacing.lg, gap: spacing.lg }}
      accessibilityLabel="Loading"
      accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ gap: 6 }}>
          <View
            style={{
              height: 14,
              width: '60%',
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.sm,
            }}
          />
          <View
            style={{
              height: 11,
              width: '40%',
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.sm,
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

export function OfflineBanner() {
  const { t } = useTranslation();
  const net = useNetInfo();
  const { colors, spacing } = useTheme();
  const offline = net.isConnected === false || net.isInternetReachable === false;
  if (!offline) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={{
        backgroundColor: colors.warningSoft,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.lg,
        flexDirection: 'row',
        gap: spacing.sm,
        alignItems: 'center',
      }}>
      <Icon name="cloud-off" tone="warning" size={18} />
      <Text variant="caption" tone="warning" style={{ flex: 1 }}>
        {t('common.offline')}
      </Text>
    </View>
  );
}

export function useIsOnline(): boolean {
  const net = useNetInfo();
  return !(net.isConnected === false || net.isInternetReachable === false);
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
});
