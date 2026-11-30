import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Avatar } from '@/components/ui/Avatar';
import { Divider } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrencyCompact } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { ratio, sales360Api } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function TeamScreen() {
  const { t } = useTranslation();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const q = useQuery({
    queryKey: ['sales360', 'team', origin, company],
    queryFn: ({ signal }) => sales360Api.team(company, signal),
  });
  if (q.isPending) return <SkeletonList />;
  if (q.isError) return <ErrorView error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const money = (v: number) => formatCurrencyCompact(v, d.currency, prefs, 2);
  if (!d.members.length) return <EmptyView title={t('manager.noTeam')} icon="groups" />;

  return (
    <Screen
      edges={['bottom']}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      contentStyle={{ gap: spacing.section }}>
      <View
        style={{
          backgroundColor: colors.primary,
          borderRadius: radius.xl,
          padding: spacing.xl,
          gap: 10,
        }}>
        <Text variant="label" tone="onPrimary" style={{ opacity: 0.85 }}>
          {t('manager.teamTotals')}
        </Text>
        <View style={styles.baseline}>
          <Text variant="hero" tone="onPrimary">
            {money(d.totals.month_value)}
          </Text>
          {d.totals.target > 0 ? (
            <Text tone="onPrimary" style={{ opacity: 0.8 }}>
              {t('home.ofTarget', { target: money(d.totals.target) })}
            </Text>
          ) : null}
        </View>
        {d.totals.target > 0 ? (
          <ProgressBar
            value={ratio(d.totals.month_value, d.totals.target)}
            color={colors.onPrimary}
            track="rgba(255,255,255,0.22)"
          />
        ) : null}
        <Text variant="caption" tone="onPrimary" style={{ opacity: 0.85 }}>
          {t('manager.checkedIn', { count: d.totals.checked_in, total: d.members.length })}
        </Text>
      </View>

      <View>
        {d.members.map((m, i) => {
          const name = m.employee_name ?? m.sales_person;
          const share = ratio(m.month_value, m.target);
          const presence = m.first_in
            ? m.last_log === 'OUT'
              ? t('manager.member.out')
              : t('manager.member.in', { time: m.first_in.slice(11, 16) })
            : t('manager.member.notIn');
          return (
            <View key={m.sales_person}>
              {i > 0 ? <Divider inset={56} /> : null}
              <View
                style={styles.member}
                accessible
                accessibilityLabel={`${name}, ${money(m.month_value)}${m.target ? ` / ${money(m.target)}` : ''}, ${presence}`}>
                <Avatar name={name} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.between}>
                    <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text variant="bodyStrong">{money(m.month_value)}</Text>
                  </View>
                  {m.target ? (
                    <ProgressBar
                      value={share}
                      height={4}
                      color={share >= 1 ? colors.success : colors.primary}
                    />
                  ) : null}
                  <View style={styles.between}>
                    <Text variant="caption" tone={m.first_in ? 'success' : 'warning'}>
                      {presence}
                    </Text>
                    <Text variant="caption" tone="textMuted">
                      {m.target ? `${Math.round(share * 100)}% · ` : ''}
                      {t('manager.member.today', {
                        count: m.today_count,
                        value: money(m.today_value),
                      })}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
