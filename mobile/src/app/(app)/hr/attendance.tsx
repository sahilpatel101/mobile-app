import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { toISODate } from '@/lib/format';
import { useOrigin } from '@/lib/hooks';
import { attendanceCounts, hrApi, monthGrid, type AttendanceStatus } from '@/modules/hr';
import { useTheme } from '@/theme/ThemeProvider';

const ORDER: AttendanceStatus[] = [
  'Present',
  'Half Day',
  'Work From Home',
  'On Leave',
  'Absent',
  'Holiday',
];

export default function AttendanceScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const origin = useOrigin();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const from = toISODate(new Date(ym.y, ym.m, 1));
  const to = toISODate(new Date(ym.y, ym.m + 1, 0));
  const today = toISODate(now);

  const q = useQuery({
    queryKey: ['hr', 'attendance', origin, from],
    queryFn: ({ signal }) => hrApi.attendanceCalendar(from, to, signal),
  });

  const tone: Record<AttendanceStatus, string> = {
    Present: colors.success,
    'Half Day': colors.warning,
    'Work From Home': colors.info,
    'On Leave': colors.info,
    Absent: colors.danger,
    Holiday: colors.textMuted,
  };
  const shift = (d: number) =>
    setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));
  let title = `${ym.m + 1}/${ym.y}`;
  try {
    title = new Date(ym.y, ym.m, 1).toLocaleDateString(i18n.language, {
      month: 'long',
      year: 'numeric',
    });
  } catch {}
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    try {
      return new Date(2024, 0, 1 + i).toLocaleDateString(i18n.language, { weekday: 'narrow' });
    } catch {
      return '';
    }
  });
  const events = q.data ?? {};
  const counts = attendanceCounts(events);

  return (
    <Screen
      edges={['bottom']}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      contentStyle={{ gap: spacing.section }}>
      <View style={styles.nav}>
        <IconButton icon="chevron-left" label={t('hr.attendance.prev')} onPress={() => shift(-1)} />
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <IconButton icon="chevron-right" label={t('hr.attendance.next')} onPress={() => shift(1)} />
      </View>

      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError ? (
        <ErrorView error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <View style={styles.grid}>
            {weekdays.map((w, i) => (
              <Text
                key={`w${i}`}
                variant="caption"
                tone="textMuted"
                align="center"
                style={styles.cell}>
                {w}
              </Text>
            ))}
            {monthGrid(ym.y, ym.m).map((date, i) => {
              const status = date ? events[date] : undefined;
              const isToday = date === today;
              return (
                <View
                  key={date ?? `p${i}`}
                  style={styles.cell}
                  accessible={!!date}
                  accessibilityLabel={
                    date
                      ? `${date}${status ? `: ${t(`hr.attendance.legend.${status}`)}` : ''}`
                      : undefined
                  }>
                  {date ? (
                    <View
                      style={[
                        styles.day,
                        {
                          borderRadius: radius.md,
                          backgroundColor:
                            status && status !== 'Holiday' ? colors.surfaceAlt : 'transparent',
                          borderWidth: isToday ? 2 : 0,
                          borderColor: colors.primaryFg,
                        },
                      ]}>
                      <Text variant="label" style={{ color: status ? tone[status] : colors.text }}>
                        {Number(date.slice(8))}
                      </Text>
                      {status ? (
                        <View style={[styles.dot, { backgroundColor: tone[status] }]} />
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={styles.legend}>
            {ORDER.filter((s) => counts[s]).map((s) => (
              <View key={s} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: tone[s] }]} />
                <Text variant="caption">
                  {t(`hr.attendance.legend.${s}`)} {counts[s]}
                </Text>
              </View>
            ))}
            {Object.keys(counts).length === 0 ? (
              <Text tone="textMuted">{t('hr.attendance.none')}</Text>
            ) : null}
          </View>
        </>
      )}

      <Button
        title={t('hr.attendance.request')}
        icon="edit-calendar"
        variant="secondary"
        fullWidth
        onPress={() => router.push('/hr/attendance-request')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  day: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
