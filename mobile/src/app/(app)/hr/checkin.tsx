import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { getList, insertIdempotent, type DocBase } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { toISODate } from '@/lib/format';
import { useOrigin } from '@/lib/hooks';
import { newRequestId } from '@/lib/id';
import { getCurrentLocation } from '@/lib/location';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { nextLogType } from '@/modules/hr';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

interface CheckinRow {
  name: string;
  log_type: 'IN' | 'OUT';
  time: string;
  latitude?: number | null;
}

const timeOf = (dt: string) => dt.slice(11, 16);

export default function CheckinScreen() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { colors, spacing } = useTheme();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const requestId = useRef(newRequestId());
  const [locNote, setLocNote] = useState<string | null>(null);
  const today = toISODate(new Date());

  const logs = useQuery({
    queryKey: ['list', origin, 'Employee Checkin', employee?.name, today],
    queryFn: ({ signal }) =>
      getList<CheckinRow>('Employee Checkin', {
        fields: ['name', 'log_type', 'time', 'latitude'],
        filters: [
          ['employee', '=', employee!.name],
          ['time', '>=', `${today} 00:00:00`],
        ],
        orderBy: 'time asc',
        limit: 50,
        signal,
      }),
    enabled: !!employee,
  });
  const rows = logs.data?.data ?? [];
  const next = nextLogType(rows);

  const punch = useMutation({
    mutationFn: async () => {
      setLocNote(t('hr.checkin.locating'));
      // Location is attached when available; the punch is never blocked on GPS.
      const loc = await getCurrentLocation().catch(() => null);
      setLocNote(
        loc
          ? t('hr.checkin.withLocation', { acc: Math.round(loc.accuracy ?? 0) })
          : t('hr.checkin.noLocation'),
      );
      return insertIdempotent<DocBase & CheckinRow>('Employee Checkin', {
        employee: employee!.name,
        log_type: next,
        ...(loc ? { latitude: loc.latitude, longitude: loc.longitude } : {}),
        mobile_request_id: requestId.current,
      });
    },
    onSuccess: async (row) => {
      requestId.current = newRequestId();
      toast(
        t('hr.checkin.done', { type: t(`hr.checkin.${row.log_type}`), time: timeOf(row.time) }),
      );
      await qc.invalidateQueries({ queryKey: ['list', origin, 'Employee Checkin'] });
      await qc.invalidateQueries({ queryKey: ['sales360'] });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;

  return (
    <Screen
      edges={['bottom']}
      refreshing={logs.isRefetching}
      onRefresh={() => void logs.refetch()}
      contentStyle={{ gap: spacing.section }}>
      <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg }}>
        <View style={[styles.clock, { backgroundColor: colors.surfaceAlt }]}>
          <Icon name="fingerprint" size={48} tone="primary" />
        </View>
        <Text variant="heading">{employee.employee_name}</Text>
        <Text variant="caption" tone="textMuted">
          {new Date().toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
      </View>
      <Button
        testID="punch"
        title={next === 'IN' ? t('hr.checkin.punchIn') : t('hr.checkin.punchOut')}
        icon={next === 'IN' ? 'login' : 'logout'}
        size="lg"
        variant={next === 'IN' ? 'primary' : 'secondary'}
        fullWidth
        loading={punch.isPending}
        disabled={!online || logs.isPending}
        onPress={() => {
          if (!punch.isPending) punch.mutate();
        }}
      />
      {locNote ? (
        <Text variant="caption" tone="textMuted" align="center">
          {locNote}
        </Text>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading" accessibilityRole="header">
          {t('hr.checkin.today')}
        </Text>
        {logs.isPending ? (
          <SkeletonList rows={2} />
        ) : logs.isError ? (
          <ErrorView error={logs.error} onRetry={() => void logs.refetch()} />
        ) : rows.length === 0 ? (
          <Text tone="textMuted">{t('hr.checkin.none')}</Text>
        ) : (
          rows.map((r, i) => (
            <View key={r.name}>
              {i > 0 ? <Divider inset={36} /> : null}
              <View style={styles.log}>
                <Icon
                  name={r.log_type === 'IN' ? 'login' : 'logout'}
                  tone={r.log_type === 'IN' ? 'success' : 'textMuted'}
                />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {t(`hr.checkin.${r.log_type}`)}
                </Text>
                {r.latitude ? <Icon name="place" size={16} tone="textMuted" /> : null}
                <Text variant="mono">{timeOf(r.time)}</Text>
              </View>
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  clock: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  log: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
});
