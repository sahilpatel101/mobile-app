import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export default function OrderPlaced() {
  const p = useLocalSearchParams<{
    name: string;
    state: 'submitted' | 'draft' | 'pending';
    status?: string;
    workflow_state?: string;
    reason?: string;
    customer?: string;
    customer_name?: string;
  }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const ok = p.state === 'submitted';

  return (
    <Screen
      edges={['bottom']}
      contentStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        gap: spacing.xl,
        padding: spacing.xl,
      }}>
      <Stack.Screen
        options={{ title: t('orderPlaced.title'), headerBackVisible: false, gestureEnabled: false }}
      />
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        <View style={[styles.icon, { backgroundColor: colors.surfaceAlt }]}>
          <Icon
            name={ok ? 'check-circle' : 'schedule'}
            size={44}
            color={ok ? colors.success : colors.warning}
          />
        </View>
        <Text variant="title" align="center" accessibilityRole="header">
          {t('orderPlaced.title')}
        </Text>
        <Text variant="mono" style={{ fontSize: 16 }} selectable>
          {p.name}
        </Text>
        {p.customer_name ? (
          <Text tone="textMuted" align="center">
            {p.customer_name}
          </Text>
        ) : null}
        <Text
          variant="bodyStrong"
          tone={ok ? 'success' : 'warning'}
          align="center"
          accessibilityLiveRegion="polite">
          {ok
            ? t('orderPlaced.submitted', { status: p.status ?? '' })
            : p.state === 'pending'
              ? t('orderPlaced.pending', { state: p.workflow_state || '—' })
              : t('orderPlaced.draft')}
        </Text>
        {p.reason ? (
          <Text variant="caption" tone="textMuted" align="center">
            {t('orderPlaced.draftReason', { reason: p.reason })}
          </Text>
        ) : null}
        {!ok ? (
          <Text variant="caption" tone="textMuted" align="center">
            {t('orderPlaced.draftNote')}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: spacing.md }}>
        <Button
          title={t('orderPlaced.viewOrder')}
          size="lg"
          fullWidth
          onPress={() =>
            router.replace({ pathname: '/sales-order/[name]', params: { name: p.name } })
          }
        />
        {p.customer ? (
          <Button
            title={t('orderPlaced.bookAnother')}
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() =>
              router.replace({
                pathname: '/order/catalogue',
                params: { customer: p.customer, customer_name: p.customer_name ?? '' },
              })
            }
          />
        ) : null}
        <Button
          title={t('orderPlaced.done')}
          variant="ghost"
          fullWidth
          onPress={() => router.dismissTo('/')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  icon: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
});
