import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { insertIdempotent, type DocBase } from '@/api/frappe';
import { EmptyView, useIsOnline } from '@/components/data/StateViews';
import { DateField, SelectField } from '@/components/forms/Fields';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { toISODate } from '@/lib/format';
import { newRequestId } from '@/lib/id';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const REASONS = ['On Duty', 'Work From Home'] as const;

export default function AttendanceRequestScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { spacing } = useTheme();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const requestId = useRef(newRequestId()).current;
  const today = toISODate(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState<(typeof REASONS)[number]>('On Duty');
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () =>
      insertIdempotent<DocBase>('Attendance Request', {
        employee: employee!.name,
        company: employee!.company,
        from_date: from,
        to_date: to,
        reason,
        explanation: explanation.trim() || undefined,
        mobile_request_id: requestId,
      }),
    onSuccess: async (doc) => {
      toast(t('hr.attendanceRequest.created', { name: doc.name }));
      await qc.invalidateQueries({ queryKey: ['hr'] });
      router.replace('/hr/attendance');
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;

  return (
    <Screen edges={['bottom']} keyboard contentStyle={{ gap: spacing.lg }}>
      <DateField
        label={t('hr.attendanceRequest.fromDate')}
        required
        value={from}
        onChange={(v) => {
          setFrom(v);
          if (to < v) setTo(v);
        }}
      />
      <DateField
        label={t('hr.attendanceRequest.toDate')}
        required
        value={to}
        minimumDate={from}
        onChange={setTo}
        error={error}
      />
      <SelectField
        label={t('hr.attendanceRequest.reason')}
        required
        options={REASONS}
        value={reason}
        onChange={setReason}
        getLabel={(r) => t(`hr.attendanceRequest.reasons.${r}`)}
      />
      <TextField
        label={t('hr.attendanceRequest.explanation')}
        value={explanation}
        onChangeText={setExplanation}
        multiline
        maxLength={500}
        style={{ minHeight: 88, textAlignVertical: 'top' }}
      />
      <Button
        title={t('hr.attendanceRequest.submit')}
        icon="send"
        size="lg"
        fullWidth
        loading={save.isPending}
        disabled={!online || save.isSuccess}
        onPress={() => {
          if (to < from) return setError(t('hr.attendanceRequest.toBeforeFrom'));
          setError('');
          if (!save.isPending) save.mutate();
        }}
      />
    </Screen>
  );
}
