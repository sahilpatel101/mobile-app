import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, View } from 'react-native';

import { insertIdempotent, type DocBase } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { DateField, SelectField } from '@/components/forms/Fields';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { toISODate } from '@/lib/format';
import { useOrigin } from '@/lib/hooks';
import { newRequestId } from '@/lib/id';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { hrApi } from '@/modules/hr';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function LeaveApplyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing } = useTheme();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const requestId = useRef(newRequestId()).current;
  const today = toISODate(new Date());
  const [leaveType, setLeaveType] = useState<string | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const types = useQuery({
    queryKey: ['hr', 'leave-types', origin, employee?.name, from],
    queryFn: ({ signal }) => hrApi.leaveTypes(employee!.name, from, signal),
    enabled: !!employee,
  });

  const save = useMutation({
    mutationFn: () =>
      insertIdempotent<DocBase>('Leave Application', {
        employee: employee!.name,
        company: employee!.company,
        leave_type: leaveType,
        from_date: from,
        to_date: halfDay ? from : to,
        half_day: halfDay ? 1 : 0,
        half_day_date: halfDay ? from : undefined,
        description: reason.trim() || undefined,
        leave_approver: employee!.leave_approver ?? undefined,
        status: 'Open',
        mobile_request_id: requestId,
      }),
    onSuccess: async (doc) => {
      toast(t('hr.leave.created', { name: doc.name, approver: employee?.leave_approver ?? '' }));
      await qc.invalidateQueries({ queryKey: ['hr'] });
      router.replace('/hr/leave');
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;

  const onSave = () => {
    const e: Record<string, string> = {};
    if (!leaveType) e.leaveType = t('common.required', { field: t('hr.leave.leaveType') });
    if (!halfDay && to < from) e.to = t('hr.attendanceRequest.toBeforeFrom');
    setErrors(e);
    if (!Object.keys(e).length && !save.isPending) save.mutate();
  };

  return (
    <Screen edges={['bottom']} keyboard contentStyle={{ gap: spacing.lg }}>
      {types.isPending ? (
        <SkeletonList rows={1} />
      ) : types.isError ? (
        <ErrorView error={types.error} onRetry={() => void types.refetch()} />
      ) : (
        <SelectField
          label={t('hr.leave.leaveType')}
          required
          options={types.data}
          value={leaveType}
          onChange={setLeaveType}
          error={errors.leaveType}
        />
      )}
      <DateField
        label={t('hr.leave.fromDate')}
        required
        value={from}
        onChange={(v) => {
          setFrom(v);
          if (to < v) setTo(v);
        }}
      />
      {!halfDay ? (
        <DateField
          label={t('hr.leave.toDate')}
          required
          value={to}
          minimumDate={from}
          onChange={setTo}
          error={errors.to}
        />
      ) : null}
      <View style={styles.switchRow}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t('hr.leave.halfDay')}
        </Text>
        <Switch
          value={halfDay}
          onValueChange={setHalfDay}
          accessibilityLabel={t('hr.leave.halfDay')}
          trackColor={{ true: colors.primary, false: colors.surfaceStrong }}
          thumbColor="#FFFFFF"
        />
      </View>
      <TextField
        label={t('hr.leave.reason')}
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        style={{ minHeight: 88, textAlignVertical: 'top' }}
      />
      {employee.leave_approver ? (
        <Text variant="caption" tone="textMuted">
          {t('hr.leave.approver', { name: employee.leave_approver })}
        </Text>
      ) : null}
      <Button
        title={t('hr.leave.submit')}
        icon="send"
        size="lg"
        fullWidth
        loading={save.isPending}
        disabled={!online || save.isSuccess}
        onPress={onSave}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
