import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatDate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { hrApi } from '@/modules/hr';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const TONE: Record<string, Tone> = { Draft: 'warning', Approved: 'success', Rejected: 'danger' };

export default function ExpensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const employee = useSession((s) => s.context?.employee);

  const summary = useQuery({
    queryKey: ['hr', 'expense-summary', origin],
    queryFn: ({ signal }) => hrApi.expenseSummary(signal),
    enabled: !!employee,
  });
  const claims = useQuery({
    queryKey: ['hr', 'expense-claims', origin, employee?.name],
    queryFn: ({ signal }) => hrApi.expenseClaims(employee!.name, signal),
    enabled: !!employee,
  });
  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;
  const cur = summary.data?.currency ?? null;
  const money = (v: number, c?: string | null) =>
    formatCurrency(v ?? 0, c ?? cur, { ...prefs, currency_precision: 0 });

  return (
    <Screen
      edges={['bottom']}
      refreshing={summary.isRefetching || claims.isRefetching}
      onRefresh={() => {
        void summary.refetch();
        void claims.refetch();
      }}
      contentStyle={{ gap: spacing.section }}>
      {summary.isPending ? (
        <SkeletonList rows={1} />
      ) : summary.isError ? (
        <ErrorView error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <View style={styles.kpis}>
          {[
            { k: 'pending', v: summary.data.total_pending_amount, tone: 'warning' as const },
            { k: 'approved', v: summary.data.total_approved_amount, tone: 'success' as const },
            { k: 'rejected', v: summary.data.total_rejected_amount, tone: 'danger' as const },
          ].map((x) => (
            <View
              key={x.k}
              style={[
                styles.kpi,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: radius.lg,
                  padding: spacing.md,
                },
              ]}>
              <Text variant="caption" tone="textMuted">
                {t(`hr.expense.${x.k}`)}
              </Text>
              <Text variant="bodyStrong" tone={x.tone} numberOfLines={1} adjustsFontSizeToFit>
                {money(x.v)}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Button
        title={t('hr.expense.new')}
        icon="add"
        size="lg"
        fullWidth
        onPress={() => router.push('/hr/expense-new')}
      />

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading" accessibilityRole="header">
          {t('hr.expense.claims')}
        </Text>
        {claims.isPending ? (
          <SkeletonList rows={2} />
        ) : claims.isError ? (
          <ErrorView error={claims.error} onRetry={() => void claims.refetch()} />
        ) : claims.data.length === 0 ? (
          <Text tone="textMuted">{t('hr.expense.none')}</Text>
        ) : (
          claims.data.map((c, i) => (
            <View key={c.name}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="mono">{c.name}</Text>
                  <Text variant="caption" tone="textMuted">
                    {formatDate(c.posting_date, prefs)} ·{' '}
                    {t('hr.expense.items', { count: c.total_expenses })}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="bodyStrong">{money(c.total_claimed_amount, c.currency)}</Text>
                  <Badge
                    label={t(`hr.expense.status.${c.approval_status}`)}
                    tone={TONE[c.approval_status] ?? 'neutral'}
                  />
                </View>
              </View>
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kpis: { flexDirection: 'row', gap: 10 },
  kpi: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
});
