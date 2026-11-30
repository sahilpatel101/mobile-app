import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { applyWorkflow, cancelDoc, getDoc, getWorkflowTransitions, submitDoc } from '@/api/frappe';
import { ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { Badge, statusTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, Divider, Field, ListRow, Section } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { confirmAsync, notify } from '@/lib/dialogs';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { salesOrderStatus, type SalesOrder } from '@/modules/salesOrder';
import { STALE } from '@/providers/queryClient';
import { useCan, useSession } from '@/stores/session';

const DOCTYPE = 'Sales Order';

export default function SalesOrderDetail() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const workflow = useSession((s) => s.context?.workflows?.[DOCTYPE]);
  const canWrite = useCan(DOCTYPE, 'write');
  const canSubmit = useCan(DOCTYPE, 'submit');
  const canCancel = useCan(DOCTYPE, 'cancel');

  const key = ['doc', origin, DOCTYPE, name] as const;
  const doc = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getDoc<SalesOrder>(DOCTYPE, name, signal),
    staleTime: STALE.transaction,
  });

  const transitions = useQuery({
    queryKey: ['transitions', origin, DOCTYPE, name, doc.data?.modified],
    queryFn: () => getWorkflowTransitions({ doctype: DOCTYPE, name }),
    enabled: !!workflow && doc.isSuccess && doc.data.docstatus !== 2,
  });

  const afterChange = async (updated: SalesOrder, messageKey: string) => {
    qc.setQueryData(key, updated);
    await qc.invalidateQueries({ queryKey: ['list'] });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
    await qc.invalidateQueries({ queryKey: key });
    notify(t(messageKey, { name: updated.name }));
  };

  const submit = useMutation({
    mutationFn: (so: SalesOrder) => submitDoc<SalesOrder>(so),
    onSuccess: (so) => afterChange(so, 'salesOrders.submitted'),
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });
  const cancel = useMutation({
    mutationFn: () => cancelDoc<SalesOrder>(DOCTYPE, name),
    onSuccess: (so) => afterChange(so, 'salesOrders.cancelledMsg'),
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });
  const wfAction = useMutation({
    mutationFn: (action: string) =>
      applyWorkflow<SalesOrder>({ doctype: DOCTYPE, name } as SalesOrder, action),
    onSuccess: (so) => afterChange(so, 'salesOrders.updated'),
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });
  const busy = submit.isPending || cancel.isPending || wfAction.isPending;

  if (doc.isPending) return <SkeletonList />;
  if (doc.isError) return <ErrorView error={doc.error} onRetry={() => void doc.refetch()} />;
  const so = doc.data;
  const status = salesOrderStatus(so);
  const money = (v: number | undefined) => formatCurrency(v ?? 0, so.currency, prefs);

  const confirm = (message: string, onOk: () => void, destructive = false) =>
    void confirmAsync({
      title: so.name,
      message,
      okText: t('common.ok'),
      cancelText: t('common.cancel'),
      destructive,
    }).then((ok) => ok && onOk());

  const actions: React.ReactNode[] = [];
  if (workflow) {
    for (const tr of transitions.data ?? []) {
      actions.push(
        <Button
          key={tr.action}
          title={tr.action}
          variant={actions.length === 0 ? 'primary' : 'secondary'}
          onPress={() =>
            confirm(`${tr.action} → ${tr.next_state}`, () => wfAction.mutate(tr.action))
          }
          loading={wfAction.isPending && wfAction.variables === tr.action}
          disabled={busy || !online}
        />,
      );
    }
  } else if (so.docstatus === 0 && canSubmit) {
    actions.push(
      <Button
        key="submit"
        testID="so-submit"
        title={t('common.submit')}
        icon="done-all"
        onPress={() =>
          confirm(t('salesOrders.confirmSubmit', { name: so.name }), () => submit.mutate(so))
        }
        loading={submit.isPending}
        disabled={busy || !online}
      />,
    );
  }
  if (so.docstatus === 0 && canWrite) {
    actions.push(
      <Button
        key="edit"
        title={t('common.edit')}
        icon="edit"
        variant="secondary"
        onPress={() => router.push({ pathname: '/sales-order/new', params: { name: so.name } })}
        disabled={busy}
      />,
    );
  }
  if (
    !workflow &&
    so.docstatus === 1 &&
    canCancel &&
    !['Closed', 'Completed'].includes(so.status)
  ) {
    actions.push(
      <Button
        key="cancel"
        title={t('salesOrders.cancelOrder')}
        variant="ghost"
        onPress={() =>
          confirm(t('salesOrders.confirmCancel', { name: so.name }), () => cancel.mutate(), true)
        }
        loading={cancel.isPending}
        disabled={busy || !online}
      />,
    );
  }

  return (
    <Screen edges={['bottom']} refreshing={doc.isRefetching} onRefresh={() => void doc.refetch()}>
      <Stack.Screen options={{ title: so.name }} />
      <View style={{ gap: 6 }}>
        <Text variant="title" selectable>
          {so.customer_name || so.customer}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text tone="textMuted" selectable>
            {so.name}
          </Text>
          <Badge label={status} tone={statusTone(status)} />
          {workflow && so.workflow_state ? (
            <Badge label={String(so.workflow_state)} tone="primary" />
          ) : null}
        </View>
        <Text variant="kpi">{money(so.rounded_total || so.grand_total)}</Text>
      </View>

      {actions.length ? <View style={{ gap: 8 }}>{actions}</View> : null}

      <Card>
        <Field label={t('salesOrders.fields.company')} value={so.company} />
        <Field
          label={t('salesOrders.fields.transaction_date')}
          value={formatDate(so.transaction_date, prefs)}
        />
        <Field
          label={t('salesOrders.fields.delivery_date')}
          value={formatDate(so.delivery_date, prefs)}
        />
        <Field label={t('salesOrders.fields.po_no')} value={so.po_no} />
        <Field label={t('salesOrders.fields.selling_price_list')} value={so.selling_price_list} />
        {so.docstatus === 1 ? (
          <>
            <Field
              label={t('salesOrders.fields.per_delivered')}
              value={`${formatNumber(so.per_delivered ?? 0, 0)}%`}
            />
            <Field
              label={t('salesOrders.fields.per_billed')}
              value={`${formatNumber(so.per_billed ?? 0, 0)}%`}
            />
          </>
        ) : null}
      </Card>

      <Section title={`${t('salesOrders.items')} (${so.items.length})`}>
        <Card padded={false}>
          {so.items.map((it, i) => (
            <View key={it.name ?? `${it.item_code}-${i}`}>
              {i > 0 ? <Divider inset={16} /> : null}
              <ListRow
                title={it.item_name || it.item_code}
                subtitle={`${formatNumber(it.qty, 2, prefs)} ${it.uom ?? ''} × ${money(it.rate)}`}
                meta={it.item_name && it.item_name !== it.item_code ? it.item_code : undefined}
                onPress={() =>
                  router.push({ pathname: '/item/[name]', params: { name: it.item_code } })
                }
                right={<Text variant="bodyStrong">{money(it.amount)}</Text>}
              />
            </View>
          ))}
        </Card>
      </Section>

      {so.taxes?.length ? (
        <Section title={t('salesOrders.taxes')}>
          <Card>
            {so.taxes.map((tx) => (
              <Field key={tx.name} label={tx.description} value={money(tx.tax_amount)} />
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title={t('salesOrders.totals')}>
        <Card>
          <Field label={t('salesOrders.fields.net_total')} value={money(so.net_total)} />
          <Field
            label={t('salesOrders.fields.total_taxes_and_charges')}
            value={money(so.total_taxes_and_charges)}
          />
          {so.discount_amount ? (
            <Field
              label={t('salesOrders.fields.discount_amount')}
              value={money(so.discount_amount)}
            />
          ) : null}
          <Field label={t('salesOrders.fields.grand_total')} value={money(so.grand_total)} />
          {so.rounded_total ? (
            <Field label={t('salesOrders.fields.rounded_total')} value={money(so.rounded_total)} />
          ) : null}
          <Text variant="caption" tone="textMuted" style={{ marginTop: 8 }}>
            {t('salesOrders.serverCalculated')}
          </Text>
        </Card>
      </Section>
    </Screen>
  );
}
