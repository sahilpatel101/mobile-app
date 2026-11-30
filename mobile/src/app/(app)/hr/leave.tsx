import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Divider } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatDate, formatNumber } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { hrApi } from '@/modules/hr';
import { ratio } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const STATUS_TONE: Record<string, Tone> = {
  Open: 'warning',
  Approved: 'success',
  Rejected: 'danger',
  Cancelled: 'neutral',
};

export default function LeaveScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const employee = useSession((s) => s.context?.employee);

  const balances = useQuery({
    queryKey: ['hr', 'leave-balance', origin],
    queryFn: ({ signal }) => hrApi.leaveBalances(signal),
    enabled: !!employee,
  });
  const apps = useQuery({
    queryKey: ['hr', 'leave-apps', origin, employee?.name],
    queryFn: ({ signal }) => hrApi.leaveApplications(employee!.name, signal),
    enabled: !!employee,
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;
  const n = (v: number) => formatNumber(v, v % 1 ? 1 : 0, prefs);

  return (
    <Screen
      edges={['bottom']}
      refreshing={balances.isRefetching || apps.isRefetching}
      onRefresh={() => {
        void balances.refetch();
        void apps.refetch();
      }}
      contentStyle={{ gap: spacing.section }}>
      <Text variant="heading" accessibilityRole="header">
        {t('hr.leave.balances')}
      </Text>
      {balances.isPending ? (
        <SkeletonList rows={2} />
      ) : balances.isError ? (
        <ErrorView error={balances.error} onRetry={() => void balances.refetch()} />
      ) : (
        <View style={styles.grid}>
          {Object.entries(balances.data).map(([type, b]) => (
            <View
              key={type}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                },
              ]}
              accessible
              accessibilityLabel={`${type}: ${t('hr.leave.available', { balance: n(b.balance_leaves), allocated: n(b.allocated_leaves) })}`}>
              <Text variant="caption" tone="textMuted" numberOfLines={1}>
                {type}
              </Text>
              <Text variant="kpi">{n(b.balance_leaves)}</Text>
              <ProgressBar value={ratio(b.balance_leaves, b.allocated_leaves)} height={4} />
              <Text variant="caption" tone="textMuted">
                {t('hr.leave.available', {
                  balance: n(b.balance_leaves),
                  allocated: n(b.allocated_leaves),
                })}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Button
        title={t('hr.leave.apply')}
        icon="add"
        size="lg"
        fullWidth
        onPress={() => router.push('/hr/leave-apply')}
      />

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading" accessibilityRole="header">
          {t('hr.leave.applications')}
        </Text>
        {apps.isPending ? (
          <SkeletonList rows={2} />
        ) : apps.isError ? (
          <ErrorView error={apps.error} onRetry={() => void apps.refetch()} />
        ) : apps.data.length === 0 ? (
          <Text tone="textMuted">{t('hr.leave.noApplications')}</Text>
        ) : (
          apps.data.map((a, i) => (
            <View key={a.name}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{a.leave_type}</Text>
                  <Text variant="caption" tone="textMuted">
                    {formatDate(a.from_date, prefs)}
                    {a.to_date !== a.from_date ? ` – ${formatDate(a.to_date, prefs)}` : ''} ·{' '}
                    {t('hr.leave.days', { count: a.total_leave_days })}
                  </Text>
                </View>
                <Badge
                  label={t(`hr.leave.status.${a.status}`, { defaultValue: a.status })}
                  tone={STATUS_TONE[a.status] ?? 'neutral'}
                />
              </View>
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexBasis: '46%', flexGrow: 1, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
});
