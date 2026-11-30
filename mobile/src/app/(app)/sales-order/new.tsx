import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { callMethod, getDoc, insertIdempotent, updateDoc } from '@/api/frappe';
import { ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { DateField, LinkField, LinkSearchModal } from '@/components/forms/Fields';
import { Button } from '@/components/ui/Button';
import { Card, Divider, IconButton, Section } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency, toISODate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { newRequestId } from '@/lib/id';
import { logger } from '@/lib/logger';
import { notify } from '@/lib/dialogs';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { parseQty, type ItemDetailsPreview, type SalesOrder } from '@/modules/salesOrder';
import { sales360Api } from '@/modules/sales360';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const DOCTYPE = 'Sales Order';

interface Line {
  key: string;
  rowName?: string; // existing child row name when editing a draft
  item_code: string;
  item_name: string;
  qty: string;
  uom?: string;
  previewRate?: number;
  previewLoading?: boolean;
}

let lineSeq = 0;
const nextKey = () => `l${++lineSeq}`;

export default function SalesOrderForm() {
  const params = useLocalSearchParams<{
    name?: string;
    customer?: string;
    customer_name?: string;
  }>();
  const editing = !!params.name;
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const ctx = useSession((s) => s.context);
  const company = useSession((s) => s.company);
  const canCreate = useCan(DOCTYPE, 'create');
  const canWrite = useCan(DOCTYPE, 'write');
  const currency = ctx?.companies.find((c) => c.name === company)?.default_currency ?? null;

  const today = toISODate(new Date());
  const requestId = useRef(newRequestId()).current;
  const [customer, setCustomer] = useState<string | null>(params.customer ?? null);
  const [customerLabel, setCustomerLabel] = useState<string | null>(params.customer_name ?? null);
  const [transactionDate, setTransactionDate] = useState(today);
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [poNo, setPoNo] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [modified, setModified] = useState<string | undefined>();
  const [docCompany, setDocCompany] = useState<string | null>(null);

  // Editing: load the draft once.
  const existing = useQuery({
    queryKey: ['doc', origin, DOCTYPE, params.name],
    queryFn: ({ signal }) => getDoc<SalesOrder>(DOCTYPE, params.name as string, signal),
    enabled: editing,
  });
  const loaded = useRef(false);
  useEffect(() => {
    const so = existing.data;
    if (!so || loaded.current) return;
    loaded.current = true;
    setCustomer(so.customer);
    setCustomerLabel(so.customer_name ?? so.customer);
    setTransactionDate(so.transaction_date);
    setDeliveryDate(so.delivery_date ?? so.transaction_date);
    setPoNo(so.po_no ?? '');
    setModified(so.modified);
    setDocCompany(so.company);
    setLines(
      so.items.map((it) => ({
        key: nextKey(),
        rowName: it.name,
        item_code: it.item_code,
        item_name: it.item_name ?? it.item_code,
        qty: String(it.qty),
        uom: it.uom,
        previewRate: it.rate,
      })),
    );
  }, [existing.data]);

  const effectiveCompany = docCompany ?? company;

  const fetchPreview = async (line: Line, cust: string | null) => {
    const qty = parseQty(line.qty);
    if (!effectiveCompany || !(qty > 0)) return;
    setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, previewLoading: true } : l)));
    try {
      const d = await callMethod<ItemDetailsPreview>(
        'erpnext.stock.get_item_details.get_item_details',
        {
          ctx: {
            item_code: line.item_code,
            company: effectiveCompany,
            customer: cust ?? undefined,
            doctype: DOCTYPE,
            currency: currency ?? undefined,
            conversion_rate: 1,
            selling_price_list: ctx?.defaults.selling_price_list ?? undefined,
            price_list_currency: currency ?? undefined,
            plc_conversion_rate: 1,
            qty,
            transaction_date: transactionDate,
          },
        },
      );
      setLines((ls) =>
        ls.map((l) =>
          l.key === line.key
            ? {
                ...l,
                previewLoading: false,
                previewRate: d.rate ?? d.price_list_rate,
                uom: l.uom ?? d.uom ?? d.stock_uom,
                item_name: d.item_name ?? l.item_name,
              }
            : l,
        ),
      );
    } catch (e) {
      // Preview is optional: ERPNext calculates the real rate on save.
      logger.debug('item preview failed', e);
      setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, previewLoading: false } : l)));
    }
  };

  const addItem = (item_code: string, label?: string) => {
    setPicking(false);
    const existingLine = lines.find((l) => l.item_code === item_code && !l.rowName);
    if (existingLine) {
      const updated = { ...existingLine, qty: String((parseQty(existingLine.qty) || 0) + 1) };
      setLines((ls) => ls.map((l) => (l.key === existingLine.key ? updated : l)));
      void fetchPreview(updated, customer);
      return;
    }
    const line: Line = { key: nextKey(), item_code, item_name: label ?? item_code, qty: '1' };
    setLines((ls) => [...ls, line]);
    setErrors((e) => ({ ...e, items: '' }));
    void fetchPreview(line, customer);
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!customer) e.customer = t('common.required', { field: t('salesOrders.fields.customer') });
    if (!effectiveCompany)
      e.company = t('common.required', { field: t('salesOrders.fields.company') });
    if (deliveryDate < transactionDate) e.delivery_date = t('salesOrders.deliveryBeforeDate');
    if (!lines.length) e.items = t('salesOrders.noItems');
    for (const l of lines) {
      const q = parseQty(l.qty);
      if (!(q > 0)) e[`qty_${l.key}`] = t('common.required', { field: t('salesOrders.qty') });
    }
    setErrors(e);
    return Object.values(e).every((v) => !v);
  };

  const save = useMutation({
    mutationFn: async () => {
      const items = lines.map((l) => ({
        ...(l.rowName ? { name: l.rowName } : {}),
        item_code: l.item_code,
        qty: parseQty(l.qty),
        delivery_date: deliveryDate,
        ...(l.uom ? { uom: l.uom } : {}),
      }));
      const body = {
        customer,
        transaction_date: transactionDate,
        delivery_date: deliveryDate,
        po_no: poNo.trim() || undefined,
        items,
      };
      if (editing && params.name) {
        return updateDoc<SalesOrder>(DOCTYPE, params.name, { ...body, modified });
      }
      // Template tax rows come from ERPNext (validate() does not add them on its own).
      const pv = await sales360Api.previewOrder({
        customer: customer as string,
        company: effectiveCompany as string,
        delivery_date: deliveryDate,
        items: items.map((i) => ({ item_code: i.item_code, qty: i.qty, uom: i.uom })),
      });
      return insertIdempotent<SalesOrder>(DOCTYPE, {
        ...body,
        company: effectiveCompany,
        taxes_and_charges: pv.taxes_and_charges ?? undefined,
        taxes: pv.template_taxes,
        mobile_request_id: requestId,
      });
    },
    onSuccess: async (so) => {
      qc.setQueryData(['doc', origin, DOCTYPE, so.name], so);
      await qc.invalidateQueries({ queryKey: ['list'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      router.dismissTo({ pathname: '/sales-order/[name]', params: { name: so.name } });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  const onSave = () => {
    if (save.isPending || save.isSuccess) return;
    if (validate()) save.mutate();
  };

  if (!(editing ? canWrite : canCreate)) {
    return (
      <Screen edges={['bottom']}>
        <Text tone="textMuted">{t('common.notPermitted')}</Text>
      </Screen>
    );
  }
  if (editing && existing.isPending) return <SkeletonList />;
  if (editing && existing.isError)
    return <ErrorView error={existing.error} onRetry={() => void existing.refetch()} />;
  if (editing && existing.data && existing.data.docstatus !== 0) {
    return (
      <Screen edges={['bottom']}>
        <Text tone="textMuted">{t('common.submitted')}</Text>
      </Screen>
    );
  }

  const estimate = lines.reduce((sum, l) => sum + (l.previewRate ?? 0) * (parseQty(l.qty) || 0), 0);

  return (
    <Screen edges={['bottom']} keyboard>
      {editing ? <Stack.Screen options={{ title: params.name }} /> : null}

      <LinkField
        testID="so-customer"
        label={t('salesOrders.fields.customer')}
        required
        doctype="Customer"
        filters={{ disabled: 0 }}
        value={customer}
        displayValue={customerLabel}
        error={errors.customer}
        onChange={(v, opt) => {
          setCustomer(v);
          setCustomerLabel(opt?.title ?? v);
          setErrors((e) => ({ ...e, customer: '' }));
          for (const l of lines) void fetchPreview(l, v);
        }}
      />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <DateField
            label={t('salesOrders.fields.transaction_date')}
            required
            value={transactionDate}
            onChange={setTransactionDate}
          />
        </View>
        <View style={{ flex: 1 }}>
          <DateField
            label={t('salesOrders.fields.delivery_date')}
            required
            value={deliveryDate}
            minimumDate={transactionDate}
            onChange={(v) => {
              setDeliveryDate(v);
              setErrors((e) => ({ ...e, delivery_date: '' }));
            }}
            error={errors.delivery_date}
          />
        </View>
      </View>
      <Text variant="caption" tone="textMuted">
        {t('salesOrders.fields.company')}: {effectiveCompany ?? '—'}
      </Text>
      <TextField
        label={t('salesOrders.fields.po_no')}
        value={poNo}
        onChangeText={setPoNo}
        maxLength={140}
      />

      <Section title={t('salesOrders.items')}>
        <Card padded={false}>
          {lines.map((l, i) => (
            <View key={l.key}>
              {i > 0 ? <Divider inset={16} /> : null}
              <View style={[styles.line, { padding: spacing.md, gap: spacing.md }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={2}>
                    {l.item_name}
                  </Text>
                  <Text variant="caption" tone="textMuted">
                    {l.item_code}
                    {l.uom ? ` · ${l.uom}` : ''}
                    {l.previewRate !== undefined
                      ? ` · ${formatCurrency(l.previewRate, currency, prefs)}`
                      : l.previewLoading
                        ? ' · …'
                        : ''}
                  </Text>
                </View>
                <TextField
                  accessibilityLabel={`${t('salesOrders.qty')} ${l.item_name}`}
                  value={l.qty}
                  onChangeText={(v) =>
                    setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: v } : x)))
                  }
                  onEndEditing={() => void fetchPreview(l, customer)}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  error={errors[`qty_${l.key}`] ? ' ' : undefined}
                  style={{ width: 76, textAlign: 'right' }}
                />
                <IconButton
                  icon="delete-outline"
                  tone="danger"
                  label={`${t('common.remove')} ${l.item_name}`}
                  onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                />
              </View>
            </View>
          ))}
          {lines.length ? <Divider /> : null}
          <Pressable
            testID="so-add-item"
            accessibilityRole="button"
            onPress={() => setPicking(true)}
            style={({ pressed }) => [
              styles.addRow,
              {
                padding: spacing.lg,
                backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
              },
            ]}>
            <Text tone="primary" variant="bodyStrong">
              + {t('salesOrders.addItem')}
            </Text>
          </Pressable>
        </Card>
        {errors.items ? (
          <Text variant="caption" tone="danger">
            {errors.items}
          </Text>
        ) : null}
      </Section>

      {lines.length ? (
        <Card>
          <View style={styles.totalRow}>
            <Text tone="textMuted">{t('salesOrders.fields.net_total')}</Text>
            <Text variant="heading">{formatCurrency(estimate, currency, prefs)}</Text>
          </View>
          <Text variant="caption" tone="textMuted" style={{ marginTop: 6 }}>
            {t('salesOrders.previewNote')}
          </Text>
        </Card>
      ) : null}

      {!online ? (
        <Text variant="caption" tone="warning">
          {t('common.offlineAction')}
        </Text>
      ) : null}
      <Button
        testID="so-save"
        title={t('salesOrders.saveDraft')}
        icon="save"
        onPress={onSave}
        loading={save.isPending}
        disabled={!online || save.isSuccess}
        fullWidth
      />

      {picking ? (
        <LinkSearchModal
          title={t('salesOrders.addItem')}
          doctype="Item"
          filters={{ is_sales_item: 1, has_variants: 0, disabled: 0 }}
          onClose={() => setPicking(false)}
          onSelect={(opt) => addItem(opt.value, opt.title)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center' },
  addRow: { alignItems: 'center' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
