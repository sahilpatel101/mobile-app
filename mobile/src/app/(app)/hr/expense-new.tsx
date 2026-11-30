import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { insertIdempotent, type DocBase } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { DateField, SelectField } from '@/components/forms/Fields';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { formatCurrency, toISODate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { newRequestId } from '@/lib/id';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { hrApi } from '@/modules/hr';
import { parseQty } from '@/modules/salesOrder';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

interface Line {
  key: number;
  type: string | null;
  date: string;
  amount: string;
  description: string;
}

let seq = 0;

export default function ExpenseNewScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const currency = useSession(
    (s) =>
      s.context?.companies.find((c) => c.name === s.context?.employee?.company)?.default_currency ??
      null,
  );
  const requestId = useRef(newRequestId()).current;
  const today = toISODate(new Date());
  const blank = (): Line => ({ key: ++seq, type: null, date: today, amount: '', description: '' });
  const [lines, setLines] = useState<Line[]>(() => [blank()]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const types = useQuery({
    queryKey: ['hr', 'expense-types', origin],
    queryFn: ({ signal }) => hrApi.expenseTypes(signal),
    staleTime: 10 * 60_000,
  });
  const set = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((n, l) => n + (parseQty(l.amount) || 0), 0);

  const save = useMutation({
    mutationFn: async () => {
      // The desk form fills each row's Cost Center from the company default; ERPNext needs it to book the claim.
      const { cost_center } = await hrApi.companyCostCenter(employee!.company);
      return insertIdempotent<DocBase>('Expense Claim', {
        employee: employee!.name,
        company: employee!.company,
        expense_approver: employee!.expense_approver ?? undefined,
        posting_date: today,
        expenses: lines.map((l) => ({
          expense_type: l.type,
          expense_date: l.date,
          amount: parseQty(l.amount),
          // As the desk form does on Amount change; the approver can lower it before approving.
          sanctioned_amount: parseQty(l.amount),
          description: l.description.trim() || l.type,
          ...(cost_center ? { cost_center } : {}),
        })),
        cost_center: cost_center ?? undefined,
        mobile_request_id: requestId,
      });
    },
    onSuccess: async (doc) => {
      toast(
        t('hr.expense.created', { name: doc.name, approver: employee?.expense_approver ?? '' }),
      );
      await qc.invalidateQueries({ queryKey: ['hr'] });
      router.replace('/hr/expenses');
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;

  const onSave = () => {
    const e: Record<string, string> = {};
    for (const l of lines) {
      if (!l.type) e[`type${l.key}`] = t('common.required', { field: t('hr.expense.type') });
      if (!(parseQty(l.amount) > 0)) e[`amount${l.key}`] = t('hr.expense.amountRequired');
    }
    setErrors(e);
    if (!Object.keys(e).length && !save.isPending) save.mutate();
  };

  return (
    <Screen edges={['bottom']} keyboard contentStyle={{ gap: spacing.section }}>
      {types.isPending ? (
        <SkeletonList rows={2} />
      ) : types.isError ? (
        <ErrorView error={types.error} onRetry={() => void types.refetch()} />
      ) : (
        lines.map((l, i) => (
          <View
            key={l.key}
            style={{
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.lg,
              padding: spacing.lg,
              gap: spacing.md,
            }}>
            <View style={styles.lineHead}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t('hr.expense.line', { n: i + 1 })}
              </Text>
              {lines.length > 1 ? (
                <IconButton
                  icon="delete-outline"
                  tone="danger"
                  label={t('hr.expense.removeLine', { n: i + 1 })}
                  onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                />
              ) : null}
            </View>
            <SelectField
              label={t('hr.expense.type')}
              required
              options={types.data.map((x) => x.name)}
              value={l.type}
              onChange={(v) => set(l.key, { type: v })}
              error={errors[`type${l.key}`]}
            />
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <DateField
                  label={t('hr.expense.date')}
                  required
                  value={l.date}
                  onChange={(v) => set(l.key, { date: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextField
                  label={t('hr.expense.amount')}
                  required
                  value={l.amount}
                  onChangeText={(v) => set(l.key, { amount: v })}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  error={errors[`amount${l.key}`]}
                />
              </View>
            </View>
            <TextField
              label={t('hr.expense.description')}
              value={l.description}
              onChangeText={(v) => set(l.key, { description: v })}
              maxLength={140}
            />
          </View>
        ))
      )}
      <Button
        title={t('hr.expense.addLine')}
        icon="add"
        variant="secondary"
        fullWidth
        onPress={() => setLines((ls) => [...ls, blank()])}
      />
      <View style={styles.total}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t('hr.expense.total')}
        </Text>
        <Text variant="heading">{formatCurrency(total, currency, prefs)}</Text>
      </View>
      {employee.expense_approver ? (
        <Text variant="caption" tone="textMuted">
          {t('hr.expense.approver', { name: employee.expense_approver })}
        </Text>
      ) : null}
      <Button
        title={t('hr.expense.submit')}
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
  lineHead: { flexDirection: 'row', alignItems: 'center' },
  total: { flexDirection: 'row', alignItems: 'center' },
});
