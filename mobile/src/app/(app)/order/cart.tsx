import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { insertIdempotent, submitDoc } from '@/api/frappe';
import { EmptyView, useIsOnline } from '@/components/data/StateViews';
import { DateField } from '@/components/forms/Fields';
import { QtyStepper } from '@/components/sales/QtyStepper';
import { Button } from '@/components/ui/Button';
import { ComingSoonRow } from '@/components/ui/ComingSoon';
import { Divider, IconButton } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { formatCurrency, formatCurrencyCompact, formatNumber, toISODate } from '@/lib/format';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import { logger } from '@/lib/logger';
import { useErrorMessage } from '@/lib/useErrorMessage';
import type { SalesOrder } from '@/modules/salesOrder';
import { creditUsage, sales360Api } from '@/modules/sales360';
import { cartSummary, useCart } from '@/stores/cart';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.totalRow}>
      <Text
        variant={strong ? 'bodyStrong' : 'body'}
        tone={strong ? 'text' : 'textMuted'}
        style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'heading' : 'bodyStrong'}>{value}</Text>
    </View>
  );
}

export default function CartScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const workflows = useSession((s) => s.context?.workflows ?? {});
  const canSubmit = useCan('Sales Order', 'submit');
  const { customer, customerName, company, lines, requestId, setQty, remove, reset } = useCart();
  const summary = cartSummary(lines);
  const [deliveryDate, setDeliveryDate] = useState(toISODate(new Date()));

  // ERPNext dry run (prices, schemes, default tax template, credit). Debounced while tapping +/−.
  const previewLines = useMemo(
    () => summary.lines.map((l) => ({ item_code: l.item_code, qty: l.qty, uom: l.uom })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines],
  );
  const debouncedLines = useDebounced(previewLines, 400);
  const preview = useQuery({
    queryKey: ['sales360', 'preview', origin, customer, company, deliveryDate, debouncedLines],
    queryFn: ({ signal }) =>
      sales360Api.previewOrder(
        {
          customer: customer as string,
          company: company as string,
          delivery_date: deliveryDate,
          items: debouncedLines,
        },
        signal,
      ),
    enabled: !!customer && !!company && debouncedLines.length > 0 && online,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const pv = preview.data;
  const cur = pv?.currency ?? null;
  const money = (v: number) => formatCurrency(v, cur, prefs);
  const stale = preview.isFetching || debouncedLines !== previewLines;
  const credit = creditUsage(pv?.credit, pv?.grand_total ?? 0);

  const place = useMutation({
    mutationFn: async () => {
      if (!customer || !company) throw new Error('missing customer');
      // Standard document API. ERPNext recalculates prices, schemes and taxes on save; the
      // template rows are sent the way the desk form loads them (validate doesn't add them).
      const so = await insertIdempotent<SalesOrder>('Sales Order', {
        customer,
        company,
        transaction_date: toISODate(new Date()),
        delivery_date: deliveryDate,
        taxes_and_charges: pv?.taxes_and_charges ?? undefined,
        taxes: pv?.template_taxes ?? [],
        items: summary.lines.map((l) => ({
          item_code: l.item_code,
          qty: l.qty,
          uom: l.uom,
          delivery_date: deliveryDate,
        })),
        mobile_request_id: requestId,
      });
      const workflow = workflows['Sales Order'];
      if (workflow || !canSubmit || so.docstatus !== 0) {
        return { so, state: workflow ? 'pending' : 'draft', reason: '' } as const;
      }
      try {
        // Separate explicit POST (never retried automatically). Credit-limit or stock rules
        // may refuse it; the order then stays a Draft in ERPNext.
        const submitted = await submitDoc<SalesOrder>(so);
        return { so: submitted, state: 'submitted', reason: '' } as const;
      } catch (e) {
        logger.info('order kept as draft', { name: so.name });
        return { so, state: 'draft', reason: errorMessage(e) } as const;
      }
    },
    onSuccess: async ({ so, state, reason }) => {
      reset();
      toast(t('cart.created', { name: so.name }));
      await qc.invalidateQueries({ queryKey: ['list'] });
      await qc.invalidateQueries({ queryKey: ['sales360'] });
      // Catalogue and cart leave the stack: back from the result goes to the tabs.
      router.dismissAll();
      router.push({
        pathname: '/order/placed',
        params: {
          name: so.name,
          state,
          status: so.status,
          workflow_state: (so.workflow_state as string | undefined) ?? '',
          reason,
          customer: so.customer,
          customer_name: so.customer_name ?? customerName ?? '',
        },
      });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!customer || summary.count === 0) {
    return (
      <Screen edges={['bottom']}>
        <EmptyView
          title={t('cart.empty')}
          icon="shopping-cart"
          action={
            <Button title={t('cart.addItems')} variant="secondary" onPress={() => router.back()} />
          }
        />
      </Screen>
    );
  }

  const pvLine = (code: string) => pv?.items.find((i) => i.item_code === code);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen edges={[]} keyboard contentStyle={{ gap: spacing.section, paddingBottom: 130 }}>
        <View style={{ gap: 2 }}>
          <Text variant="caption" tone="textMuted">
            {t('salesOrders.fields.customer')}
          </Text>
          <Text variant="heading">{customerName}</Text>
        </View>

        {/* Lines */}
        <View>
          {summary.lines.map((l, i) => {
            const p = pvLine(l.item_code);
            return (
              <View key={l.item_code}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.line}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {l.item_name}
                    </Text>
                    <Text variant="caption" tone="textMuted">
                      {p
                        ? t('cart.rate', {
                            rate: money(p.rate),
                            qty: formatNumber(l.qty, 0, prefs),
                          })
                        : l.price !== null
                          ? t('cart.rate', {
                              rate: money(l.price),
                              qty: formatNumber(l.qty, 0, prefs),
                            })
                          : l.uom}
                      {p && p.discount_percentage > 0
                        ? ` · ${t('cart.discount', { pct: formatNumber(p.discount_percentage, 1, prefs) })}`
                        : ''}
                    </Text>
                    {p ? <Text variant="label">{money(p.amount)}</Text> : null}
                  </View>
                  <QtyStepper label={l.item_name} value={l.qty} onChange={(q) => setQty(l, q)} />
                  <IconButton
                    icon="delete-outline"
                    tone="danger"
                    label={t('cart.removeItem', { item: l.item_name })}
                    onPress={() => remove(l.item_code)}
                  />
                </View>
              </View>
            );
          })}
        </View>

        {/* AI add-on — next phase */}
        <ComingSoonRow title={t('cart.aiAddOn')} hint={t('cart.aiHint')} ai />

        <DateField
          label={t('cart.deliveryDate')}
          required
          value={deliveryDate}
          minimumDate={toISODate(new Date())}
          onChange={setDeliveryDate}
        />

        {/* Totals from ERPNext */}
        <View
          style={{
            backgroundColor: colors.surfaceAlt,
            borderRadius: radius.lg,
            padding: spacing.lg,
            gap: 10,
            opacity: stale && pv ? 0.6 : 1,
          }}>
          {preview.isError && !pv ? (
            <Text tone="danger">
              {t('cart.previewFailed')}: {errorMessage(preview.error)}
            </Text>
          ) : !pv ? (
            <Text tone="textMuted">{t('cart.calculating')}</Text>
          ) : (
            <>
              <Row label={t('cart.netTotal')} value={money(pv.net_total)} />
              {pv.taxes.map((tx, i) => (
                <Row
                  key={`${tx.description}-${i}`}
                  label={tx.description}
                  value={money(tx.tax_amount)}
                />
              ))}
              {pv.discount_amount > 0 ? (
                <Row
                  label={t('salesOrders.fields.discount_amount')}
                  value={`-${money(pv.discount_amount)}`}
                />
              ) : null}
              <Divider />
              <Row
                label={t('cart.grandTotal')}
                value={money(pv.rounded_total || pv.grand_total)}
                strong
              />
              <Text variant="caption" tone="textMuted">
                {t('cart.serverNote')}
              </Text>
            </>
          )}
        </View>

        {credit ? (
          <View style={{ gap: 8 }}>
            <View style={styles.totalRow}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t('cart.credit')}
              </Text>
              <Text variant="caption" tone={credit.exceeds ? 'danger' : 'textMuted'}>
                {t('cart.creditOf', {
                  used: formatCurrencyCompact(credit.used, cur, prefs, 2),
                  limit: formatCurrencyCompact(credit.limit, cur, prefs, 2),
                })}
              </Text>
            </View>
            <ProgressBar
              value={credit.share}
              color={
                credit.exceeds
                  ? colors.danger
                  : credit.share >= 0.8
                    ? colors.warning
                    : colors.primary
              }
              label={t('cart.credit')}
            />
            {credit.exceeds ? (
              <Text variant="caption" tone="danger">
                {t('cart.creditExceeds')}
              </Text>
            ) : null}
          </View>
        ) : null}

        {!online ? (
          <Text variant="caption" tone="warning">
            {t('common.offlineAction')}
          </Text>
        ) : null}
      </Screen>

      <View
        style={[
          styles.bottom,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            padding: spacing.lg,
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}>
        <Button
          testID="cart-place-order"
          title={
            pv
              ? `${t('cart.placeOrder')} · ${formatCurrency(pv.rounded_total || pv.grand_total, cur, { ...prefs, currency_precision: 0 })}`
              : t('cart.placeOrder')
          }
          size="lg"
          fullWidth
          loading={place.isPending}
          disabled={!online || !pv || stale || place.isSuccess}
          onPress={() => {
            if (!place.isPending && !place.isSuccess) place.mutate();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
