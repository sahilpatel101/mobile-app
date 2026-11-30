import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { callMethod, getList, insertIdempotent, type DocBase, type Filter } from '@/api/frappe';
import { ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { DateField } from '@/components/forms/Fields';
import { useCustomerParam } from '@/components/sales/CustomerPicker';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Chip, Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { formatCurrency, formatCurrencyCompact, formatDate, toISODate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { newRequestId } from '@/lib/id';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { parseQty } from '@/modules/salesOrder';
import { allocateOldestFirst } from '@/modules/sales360';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

interface Invoice {
  name: string;
  posting_date: string;
  due_date: string | null;
  outstanding_amount: number;
  grand_total: number;
  debit_to: string;
  currency: string;
}

interface ModeOfPayment {
  name: string;
  type: 'Cash' | 'Bank' | 'General' | 'Phone';
}

export default function CollectScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const company = useSession((s) => s.company);
  const companyCurrency = useSession(
    (s) => s.context?.companies.find((c) => c.name === s.company)?.default_currency ?? null,
  );
  const canCreate = useCan('Payment Entry', 'create');
  const canReadInvoices = useCan('Sales Invoice', 'read');
  const { customer, customerName, picker } = useCustomerParam();

  const requestId = useRef(newRequestId()).current;
  const today = toISODate(new Date());
  const [amount, setAmount] = useState('');
  const [pickedMode, setMode] = useState<ModeOfPayment | null>(null);
  const [refNo, setRefNo] = useState('');
  const [refDate, setRefDate] = useState(today);
  const [remarks, setRemarks] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const invoices = useQuery({
    queryKey: ['list', origin, 'Sales Invoice', 'unpaid', customer, company],
    queryFn: ({ signal }) =>
      getList<Invoice>('Sales Invoice', {
        fields: [
          'name',
          'posting_date',
          'due_date',
          'outstanding_amount',
          'grand_total',
          'debit_to',
          'currency',
        ],
        filters: [
          ['customer', '=', customer as string],
          ['docstatus', '=', 1],
          ['outstanding_amount', '>', 0],
          ...(company ? [['company', '=', company] as Filter] : []),
        ],
        orderBy: 'due_date asc, posting_date asc',
        limit: 50,
        signal,
      }),
    enabled: !!customer && canReadInvoices,
  });
  const modes = useQuery({
    queryKey: ['list', origin, 'Mode of Payment', 'enabled', company],
    queryFn: ({ signal }) =>
      getList<ModeOfPayment>('Mode of Payment', {
        fields: ['name', 'type'],
        // Only modes with an account for this company (Mode of Payment → Accounts).
        filters: [
          ['enabled', '=', 1],
          ...(company ? [['Mode of Payment Account', 'company', '=', company] as Filter] : []),
        ],
        orderBy: 'name asc',
        limit: 30,
        signal,
      }),
    enabled: canCreate,
    staleTime: 10 * 60_000,
  });

  // Default: the Cash mode (or the first one) until the user picks.
  const modeList = modes.data?.data;
  const mode = pickedMode ?? modeList?.find((m) => m.type === 'Cash') ?? modeList?.[0] ?? null;
  const rows = useMemo(() => invoices.data?.data ?? [], [invoices.data]);
  const currency = rows[0]?.currency ?? companyCurrency;
  const totalOutstanding = rows.reduce((n, r) => n + r.outstanding_amount, 0);
  const totalOverdue = rows
    .filter((r) => r.due_date && r.due_date < today)
    .reduce((n, r) => n + r.outstanding_amount, 0);
  const value = parseQty(amount);
  const selected = useMemo(() => rows.filter((r) => !excluded.has(r.name)), [rows, excluded]);
  const allocation = useMemo(() => allocateOldestFirst(value, selected), [value, selected]);
  const allocated = Object.values(allocation).reduce((n, v) => n + v, 0);
  const unallocated = Number.isFinite(value)
    ? Math.max(0, Math.round((value - allocated) * 100) / 100)
    : 0;
  const needsRef = !!mode && mode.type !== 'Cash';
  const money = (v: number) => formatCurrency(v, currency, prefs);

  const save = useMutation({
    mutationFn: async () => {
      if (!customer || !company || !mode) throw new Error('missing data');
      const account = await callMethod<{ account?: string } | null>(
        'erpnext.accounts.doctype.sales_invoice.sales_invoice.get_bank_cash_account',
        { mode_of_payment: mode.name, company },
        { httpMethod: 'GET' },
      ).catch(() => null);
      if (!account?.account) throw new Error(t('collect.noAccount', { mode: mode.name }));
      const refs = selected.filter((r) => allocation[r.name]);
      const paidFrom =
        refs[0]?.debit_to ??
        (await callMethod<string>(
          'erpnext.accounts.party.get_party_account',
          { party_type: 'Customer', party: customer, company },
          { httpMethod: 'GET' },
        ));
      // Standard document API; saved as Draft so Accounts can verify before submitting.
      return insertIdempotent<DocBase & { name: string }>('Payment Entry', {
        payment_type: 'Receive',
        company,
        posting_date: today,
        mode_of_payment: mode.name,
        party_type: 'Customer',
        party: customer,
        paid_from: paidFrom,
        paid_to: account.account,
        paid_amount: value,
        received_amount: value,
        reference_no: needsRef ? refNo.trim() : undefined,
        reference_date: needsRef ? refDate : undefined,
        remarks: remarks.trim() || undefined,
        references: refs.map((r) => ({
          reference_doctype: 'Sales Invoice',
          reference_name: r.name,
          allocated_amount: allocation[r.name],
        })),
        mobile_request_id: requestId,
      });
    },
    onSuccess: async (pe) => {
      toast(t('collect.created', { name: pe.name }));
      await qc.invalidateQueries({ queryKey: ['sales360'] });
      await qc.invalidateQueries({ queryKey: ['list'] });
      router.replace({ pathname: '/collect/receipt', params: { name: pe.name } });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  const onSave = () => {
    if (save.isPending || save.isSuccess) return;
    const e: Record<string, string> = {};
    if (!(value > 0)) e.amount = t('collect.amountRequired');
    if (!mode) e.mode = t('collect.modeRequired');
    if (needsRef && !refNo.trim()) e.refNo = t('collect.refRequired', { mode: mode?.name ?? '' });
    setErrors(e);
    if (Object.keys(e).length === 0) save.mutate();
  };

  if (!canCreate) {
    return (
      <Screen edges={['bottom']}>
        <Text tone="textMuted">{t('collect.notPermitted')}</Text>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']} keyboard contentStyle={{ gap: spacing.section }}>
      <Stack.Screen options={{ title: t('collect.title') }} />
      {customer ? (
        <>
          <View style={{ gap: 2 }}>
            <Text variant="caption" tone="textMuted">
              {t('salesOrders.fields.customer')}
            </Text>
            <Text variant="heading">{customerName}</Text>
          </View>

          {/* Amount */}
          <View style={{ gap: spacing.sm }}>
            <TextField
              testID="collect-amount"
              label={t('collect.amount')}
              required
              value={amount}
              onChangeText={(v) => {
                setAmount(v);
                setErrors((x) => ({ ...x, amount: '' }));
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              error={errors.amount}
              style={{ fontSize: 28, lineHeight: 34, minHeight: 60 }}
            />
            {rows.length > 0 ? (
              <View style={styles.chips}>
                {totalOverdue > 0 ? (
                  <Chip
                    label={t('collect.overdueChip', {
                      value: formatCurrencyCompact(totalOverdue, currency, prefs, 2),
                    })}
                    selected={value === totalOverdue}
                    onPress={() => setAmount(String(totalOverdue))}
                  />
                ) : null}
                <Chip
                  label={t('collect.fullChip', {
                    value: formatCurrencyCompact(totalOutstanding, currency, prefs, 2),
                  })}
                  selected={value === totalOutstanding}
                  onPress={() => setAmount(String(totalOutstanding))}
                />
              </View>
            ) : null}
          </View>

          {/* Mode of Payment */}
          <View style={{ gap: spacing.sm }}>
            <Text variant="label" tone="textMuted">
              {t('collect.mode')} <Text tone="danger">*</Text>
            </Text>
            {modes.isPending ? (
              <SkeletonList rows={1} />
            ) : modes.isError ? (
              <ErrorView error={modes.error} onRetry={() => void modes.refetch()} />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: spacing.sm }}>
                {modes.data.data.map((m) => (
                  <Chip
                    key={m.name}
                    label={m.name}
                    selected={mode?.name === m.name}
                    onPress={() => setMode(m)}
                  />
                ))}
              </ScrollView>
            )}
            {errors.mode ? (
              <Text variant="caption" tone="danger">
                {errors.mode}
              </Text>
            ) : null}
            {needsRef ? (
              <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
                <TextField
                  label={t('collect.referenceNo')}
                  required
                  value={refNo}
                  onChangeText={(v) => {
                    setRefNo(v);
                    setErrors((x) => ({ ...x, refNo: '' }));
                  }}
                  autoCapitalize="characters"
                  maxLength={140}
                  error={errors.refNo}
                />
                <DateField
                  label={t('collect.referenceDate')}
                  required
                  value={refDate}
                  onChange={setRefDate}
                />
              </View>
            ) : null}
          </View>

          {/* Allocation */}
          {canReadInvoices ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="heading" accessibilityRole="header">
                {t('collect.allocate')}
              </Text>
              {invoices.isPending ? (
                <SkeletonList rows={2} />
              ) : invoices.isError ? (
                <ErrorView error={invoices.error} onRetry={() => void invoices.refetch()} />
              ) : rows.length === 0 ? (
                <Text tone="textMuted">{t('collect.noInvoices')}</Text>
              ) : (
                <>
                  <Text variant="caption" tone="textMuted">
                    {t('collect.outstanding', { value: money(totalOutstanding) })}
                  </Text>
                  {rows.map((r, i) => {
                    const on = !excluded.has(r.name);
                    const overdue = !!r.due_date && r.due_date < today;
                    return (
                      <View key={r.name}>
                        {i > 0 ? <Divider inset={40} /> : null}
                        <Pressable
                          onPress={() =>
                            setExcluded((s) => {
                              const n = new Set(s);
                              if (n.has(r.name)) n.delete(r.name);
                              else n.add(r.name);
                              return n;
                            })
                          }
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          accessibilityLabel={t('collect.invoiceToggle', { name: r.name })}
                          style={styles.invoice}>
                          <Icon
                            name={on ? 'check-box' : 'check-box-outline-blank'}
                            color={on ? colors.primaryFg : colors.textMuted}
                          />
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text variant="mono">{r.name}</Text>
                            <Text variant="caption" tone={overdue ? 'warning' : 'textMuted'}>
                              {t('collect.due', {
                                date: formatDate(r.due_date ?? r.posting_date, prefs),
                              })}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            <Text variant="bodyStrong">{money(r.outstanding_amount)}</Text>
                            {allocation[r.name] ? (
                              <Text variant="caption" tone="success">
                                {t('collect.allocated', { value: money(allocation[r.name]!) })}
                              </Text>
                            ) : null}
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </>
              )}
              {unallocated > 0 ? (
                <Text variant="caption" tone="warning">
                  {t('collect.unallocated', { value: money(unallocated) })}
                </Text>
              ) : null}
            </View>
          ) : null}

          <TextField
            label={t('collect.remarks')}
            value={remarks}
            onChangeText={setRemarks}
            multiline
            maxLength={500}
            style={{ minHeight: 72, textAlignVertical: 'top' }}
          />

          {!online ? (
            <Text variant="caption" tone="warning">
              {t('common.offlineAction')}
            </Text>
          ) : null}
          <View style={{ borderRadius: radius.md }}>
            <Button
              testID="collect-save"
              title={value > 0 ? `${t('collect.save')} · ${money(value)}` : t('collect.save')}
              icon="payments"
              size="lg"
              fullWidth
              loading={save.isPending}
              disabled={!online || save.isSuccess}
              onPress={onSave}
            />
          </View>
        </>
      ) : null}
      {picker}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  invoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
});
