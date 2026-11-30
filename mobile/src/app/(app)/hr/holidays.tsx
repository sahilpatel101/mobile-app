import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { toISODate } from '@/lib/format';
import { useOrigin } from '@/lib/hooks';
import { hrApi, type Holiday } from '@/modules/hr';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function HolidaysScreen() {
  const { t, i18n } = useTranslation();
  const { colors, spacing, radius } = useTheme();
  const origin = useOrigin();
  const employee = useSession((s) => s.context?.employee);
  const q = useQuery({
    queryKey: ['hr', 'holidays', origin, employee?.name],
    queryFn: ({ signal }) => hrApi.holidays(employee!.name, signal),
    enabled: !!employee,
  });
  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;
  if (q.isPending) return <SkeletonList />;
  if (q.isError) return <ErrorView error={q.error} onRetry={() => void q.refetch()} />;
  const today = toISODate(new Date());
  const upcoming = q.data.filter((h) => h.holiday_date >= today);
  const past = q.data.filter((h) => h.holiday_date < today).reverse();
  if (!q.data.length) return <EmptyView title={t('hr.holidays.none')} icon="celebration" />;

  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    try {
      return new Date(y, m - 1, day).toLocaleDateString(i18n.language, opts);
    } catch {
      return d;
    }
  };
  const list = (rows: Holiday[], muted: boolean) =>
    rows.map((h, i) => (
      <View key={h.name}>
        {i > 0 ? <Divider inset={64} /> : null}
        <View
          style={styles.row}
          accessible
          accessibilityLabel={`${h.description}, ${fmt(h.holiday_date, { dateStyle: 'full' })}`}>
          <View
            style={[
              styles.date,
              {
                backgroundColor: colors.surfaceAlt,
                borderRadius: radius.md,
                opacity: muted ? 0.6 : 1,
              },
            ]}>
            <Text variant="caption" tone="textMuted">
              {fmt(h.holiday_date, { month: 'short' })}
            </Text>
            <Text variant="heading">{h.holiday_date.slice(8)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" tone={muted ? 'textMuted' : 'text'}>
              {h.description}
            </Text>
            <Text variant="caption" tone="textMuted">
              {fmt(h.holiday_date, { weekday: 'long' })}
            </Text>
          </View>
        </View>
      </View>
    ));

  return (
    <Screen
      edges={['bottom']}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      contentStyle={{ gap: spacing.section }}>
      {upcoming.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading" accessibilityRole="header">
            {t('hr.holidays.upcoming')}
          </Text>
          {list(upcoming, false)}
        </View>
      ) : null}
      {past.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading" accessibilityRole="header">
            {t('hr.holidays.past')}
          </Text>
          {list(past, true)}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 6 },
  date: { width: 50, height: 54, alignItems: 'center', justifyContent: 'center' },
});
