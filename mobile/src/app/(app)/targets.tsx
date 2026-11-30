import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Chip } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrencyCompact } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { ratio, sales360Api } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

type Period = 'month' | 'year';

export default function TargetsScreen() {
  const params = useLocalSearchParams<{ period?: Period }>();
  const { t } = useTranslation();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const [period, setPeriod] = useState<Period>(params.period === 'year' ? 'year' : 'month');

  const q = useQuery({
    queryKey: ['sales360', 'targets', origin, company],
    queryFn: ({ signal }) => sales360Api.targets(company, signal),
  });

  if (q.isPending) return <SkeletonList />;
  if (q.isError) return <ErrorView error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const money = (v: number) => formatCurrencyCompact(v, d.currency ?? null, prefs, 2);
  const block = period === 'month' ? d.month : d.year;
  if (!d.sales_person || !block)
    return <EmptyView title={t('moreMenu.noSalesPerson')} icon="track-changes" />;
  if (!(block.target > 0))
    return (
      <EmptyView title={t('targets.noTarget', { name: d.sales_person })} icon="track-changes" />
    );

  const share = ratio(block.achieved, block.target);
  const pct = Math.round((block.achieved / block.target) * 100);
  const gap = block.target - block.achieved;

  return (
    <Screen
      edges={['bottom']}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      contentStyle={{ gap: spacing.section }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Chip
          label={t('targets.month')}
          selected={period === 'month'}
          onPress={() => setPeriod('month')}
        />
        <Chip
          label={t('targets.year', { fy: d.fiscal_year ?? '' })}
          selected={period === 'year'}
          onPress={() => setPeriod('year')}
        />
      </View>

      {/* Ring-style headline: big % with a progress bar */}
      <View
        style={{
          backgroundColor: colors.primary,
          borderRadius: radius.xl,
          padding: spacing.xl,
          gap: 10,
        }}
        accessible
        accessibilityLabel={`${pct}%, ${t('targets.achieved', { value: money(block.achieved) })} ${t('targets.ofTarget', { target: money(block.target) })}`}>
        <Text variant="label" tone="onPrimary" style={{ opacity: 0.85 }}>
          {d.sales_person}
        </Text>
        <View style={styles.baseline}>
          <Text variant="hero" tone="onPrimary" style={{ fontSize: 44, lineHeight: 50 }}>
            {pct}%
          </Text>
          <Text tone="onPrimary" style={{ opacity: 0.85 }}>
            {t('targets.achieved', { value: money(block.achieved) })}
          </Text>
        </View>
        <ProgressBar
          value={share}
          color={colors.onPrimary}
          track="rgba(255,255,255,0.22)"
          height={8}
        />
        <Text variant="caption" tone="onPrimary" style={{ opacity: 0.85 }}>
          {t('targets.ofTarget', { target: money(block.target) })} ·{' '}
          {gap > 0
            ? t('targets.remaining', { value: money(gap) })
            : t('targets.exceeded', { value: money(-gap) })}
        </Text>
      </View>

      {d.by_group && d.by_group.length > 0 ? (
        <View style={{ gap: spacing.md }}>
          <Text variant="heading" accessibilityRole="header">
            {t('targets.byGroup')}
          </Text>
          {d.by_group.map((g) => {
            const target = period === 'month' ? g.month_target : g.year_target;
            const achieved = period === 'month' ? g.month_achieved : g.year_achieved;
            const s = ratio(achieved, target);
            return (
              <View
                key={g.item_group}
                style={{ gap: 6 }}
                accessible
                accessibilityLabel={`${g.item_group}: ${money(achieved)} / ${money(target)}`}>
                <View style={styles.between}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {g.item_group}
                  </Text>
                  <Text variant="caption" tone={achieved >= target ? 'success' : 'textMuted'}>
                    {money(achieved)} / {money(target)}
                  </Text>
                </View>
                <ProgressBar
                  value={s}
                  color={achieved >= target ? colors.success : colors.primary}
                />
              </View>
            );
          })}
        </View>
      ) : null}

      {period === 'month' && (d.commission_rate ?? 0) > 0 ? (
        <View
          style={{
            backgroundColor: colors.surfaceAlt,
            borderRadius: radius.lg,
            padding: spacing.lg,
            gap: 4,
          }}>
          <Text variant="caption" tone="textMuted">
            {t('targets.incentive')}
          </Text>
          <Text variant="kpi">{money(d.incentive_estimate ?? 0)}</Text>
          <Text variant="caption" tone="textMuted">
            {t('targets.incentiveHint', { rate: d.commission_rate })}
          </Text>
        </View>
      ) : null}

      <Text variant="caption" tone="textMuted">
        {t('targets.basis')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
