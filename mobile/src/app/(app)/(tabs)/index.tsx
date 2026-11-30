import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Bars } from '@/components/charts/Bars';
import { ErrorView, SkeletonList } from '@/components/data/StateViews';
import { runAction, useQuickActions } from '@/components/sales/QuickActionsFab';
import { Avatar } from '@/components/ui/Avatar';
import { ComingSoonRow } from '@/components/ui/ComingSoon';
import { Icon } from '@/components/ui/Icon';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatCurrencyCompact, formatDate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { ratio, sales360Api, weekdayLabel } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

function greetingKey(hour: number) {
  if (hour < 12) return 'dashboard.goodMorning';
  if (hour < 17) return 'dashboard.goodAfternoon';
  return 'dashboard.goodEvening';
}

/** KPI card: soft surface2 card, label, big value, optional sub line. */
function Kpi({
  label,
  value,
  sub,
  subTone = 'textMuted',
  onPress,
}: {
  label: string;
  value: string;
  sub?: string;
  subTone?: 'textMuted' | 'warning';
  onPress?: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[label, value, sub].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.kpi,
        {
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.lg,
          padding: spacing.lg,
          opacity: pressed ? 0.8 : 1,
        },
      ]}>
      <Text variant="caption" tone="textMuted" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="kpi" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone={subTone} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={styles.sectionHead}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
}

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const ctx = useSession((s) => s.context);
  const company = useSession((s) => s.company);
  const actions = useQuickActions();

  const home = useQuery({
    queryKey: ['sales360', 'home', origin, company],
    queryFn: ({ signal }) => sales360Api.home(company, signal),
  });

  const now = new Date();
  const locale = i18n.language;
  let today = formatDate(now.toISOString().slice(0, 10), prefs);
  let month = '';
  try {
    today = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    month = now.toLocaleDateString(locale, { month: 'long' });
  } catch {
    month = String(now.getMonth() + 1);
  }

  const d = home.data;
  const cur = d?.currency ?? null;
  const money = (v: number) => formatCurrency(v, cur, { ...prefs, currency_precision: 0 });
  const compact = (v: number) => formatCurrencyCompact(v, cur, prefs, 2);
  const sales = d?.sales;
  const achieved = sales ? ratio(sales.month_value, sales.target) : 0;
  const todayIso = d?.as_of;

  return (
    <Screen
      edges={['top']}
      refreshing={home.isRefetching}
      onRefresh={() => void home.refetch()}
      contentStyle={{ padding: spacing.xl, gap: spacing.section }}>
      {/* 1. Greeting */}
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" tone="textMuted">
            {today}
          </Text>
          <Text variant="title" accessibilityRole="header" numberOfLines={1}>
            {t(greetingKey(now.getHours()))}, {ctx?.full_name.split(' ')[0] ?? ''}
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/more')}
          accessibilityRole="button"
          accessibilityLabel={t('more.profile')}
          hitSlop={6}>
          <Avatar name={ctx?.full_name} uri={ctx?.image} size={44} />
        </Pressable>
      </View>

      {home.isPending ? (
        <SkeletonList rows={4} />
      ) : home.isError ? (
        <ErrorView error={home.error} onRetry={() => void home.refetch()} />
      ) : (
        <>
          {/* 2. Hero: month sales vs target */}
          {sales ? (
            <Pressable
              onPress={() => router.push('/sales')}
              accessibilityRole="button"
              accessibilityLabel={`${t('home.monthSales', { month })}: ${money(sales.month_value)}${sales.target ? `, ${t('home.ofTarget', { target: money(sales.target) })}` : ''}`}
              style={({ pressed }) => [
                {
                  backgroundColor: colors.primary,
                  borderRadius: radius.xl,
                  padding: spacing.xl,
                  gap: 10,
                  opacity: pressed ? 0.94 : 1,
                },
              ]}>
              <View style={styles.heroTop}>
                <Text variant="label" tone="onPrimary" style={{ opacity: 0.85 }}>
                  {t('home.monthSales', { month })}
                </Text>
                {company ? (
                  <Text
                    variant="caption"
                    tone="onPrimary"
                    style={{ opacity: 0.7, flexShrink: 1 }}
                    numberOfLines={1}>
                    {company}
                  </Text>
                ) : null}
              </View>
              <View style={styles.heroValue}>
                <Text variant="hero" tone="onPrimary" numberOfLines={1} adjustsFontSizeToFit>
                  {compact(sales.month_value)}
                </Text>
                <Text variant="body" tone="onPrimary" style={{ opacity: 0.8 }}>
                  {sales.target
                    ? t('home.ofTarget', { target: compact(sales.target) })
                    : t('home.noTarget')}
                </Text>
              </View>
              {sales.target ? (
                <ProgressBar
                  value={achieved}
                  color={colors.onPrimary}
                  track="rgba(255,255,255,0.22)"
                  label={t('home.achieved')}
                />
              ) : null}
              <View style={styles.heroStats}>
                {[
                  {
                    k: 'a',
                    label: t('home.achieved'),
                    value: sales.target ? `${Math.round(achieved * 100)}%` : '—',
                  },
                  { k: 'o', label: t('home.ordersMonth'), value: String(sales.month_count) },
                  { k: 'd', label: t('home.toDeliver'), value: String(sales.to_deliver_count) },
                ].map((s) => (
                  <View key={s.k} style={{ flex: 1 }}>
                    <Text variant="bodyStrong" tone="onPrimary">
                      {s.value}
                    </Text>
                    <Text variant="caption" tone="onPrimary" style={{ opacity: 0.75 }}>
                      {s.label}
                    </Text>
                  </View>
                ))}
              </View>
            </Pressable>
          ) : null}

          {/* 3. Quick actions */}
          {actions.length > 0 ? (
            <View style={styles.quickRow}>
              {actions.map((a) => (
                <Pressable
                  key={a.key}
                  onPress={() => runAction(router, a)}
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                  style={({ pressed }) => [styles.quick, { opacity: pressed ? 0.7 : 1 }]}>
                  <View
                    style={[
                      styles.quickIcon,
                      { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg },
                    ]}>
                    <Icon name={a.icon} tone="primary" />
                  </View>
                  <Text variant="caption" align="center" numberOfLines={1}>
                    {t(`home.quick.${a.key}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 4. KPI cards */}
          <View style={styles.grid}>
            {sales ? (
              <Kpi
                label={t('home.kpi.ordersToday')}
                value={compact(sales.today_value)}
                sub={t('home.kpi.ordersTodayCount', { count: sales.today_count })}
                onPress={() => router.push('/sales')}
              />
            ) : null}
            {d?.collections ? (
              <Kpi
                label={t('home.kpi.collectedToday')}
                value={compact(d.collections.today)}
                sub={
                  d.receivables && d.receivables.overdue > 0
                    ? t('home.kpi.overdue', { value: compact(d.receivables.overdue) })
                    : undefined
                }
                subTone="warning"
              />
            ) : null}
            {d?.collections ? (
              <Kpi
                label={t('home.kpi.collectionsMonth', { month })}
                value={compact(d.collections.month)}
              />
            ) : null}
            {d?.receivables ? (
              <Kpi
                label={t('home.kpi.outstanding')}
                value={compact(d.receivables.outstanding)}
                sub={
                  sales && sales.draft_count > 0
                    ? t('home.kpi.drafts', { count: sales.draft_count })
                    : undefined
                }
              />
            ) : null}
          </View>

          {/* 5. Week chart */}
          {d && d.week.length > 0 ? (
            <View style={{ gap: spacing.md }}>
              <SectionTitle title={t('home.salesThisWeek')} />
              {d.week.every((p) => p.value === 0) ? (
                <Text tone="textMuted">{t('home.noSalesThisWeek')}</Text>
              ) : null}
              <Bars
                points={d.week.map((p) => ({
                  key: p.date,
                  label: weekdayLabel(p.date, locale),
                  value: p.value,
                  highlight: p.date === todayIso,
                  description: `${weekdayLabel(p.date, locale)}: ${compact(p.value)}`,
                }))}
              />
            </View>
          ) : null}
        </>
      )}

      {/* 6–7. Visits and AI: next phase */}
      <View style={{ gap: spacing.md }}>
        <SectionTitle title={t('home.todaysVisits')} />
        <ComingSoonRow title={t('moreMenu.beatPlan')} hint={t('home.visitsHint')} icon="route" />
      </View>
      <View style={{ gap: spacing.md }}>
        <SectionTitle title={t('home.aiSuggestions')} />
        <ComingSoonRow title={t('home.aiSuggestions')} hint={t('home.aiHint')} ai />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heroValue: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  heroStats: { flexDirection: 'row', gap: 8, marginTop: 4 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quick: { flex: 1, alignItems: 'center', gap: 6, minHeight: 44 },
  quickIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpi: { flexBasis: '46%', flexGrow: 1, gap: 4 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
