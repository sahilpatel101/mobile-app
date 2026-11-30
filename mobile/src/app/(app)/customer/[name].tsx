import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getDoc, getList, type DocBase } from '@/api/frappe';
import { Bars } from '@/components/charts/Bars';
import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Avatar } from '@/components/ui/Avatar';
import { statusTone, Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ComingSoonRow } from '@/components/ui/ComingSoon';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Divider } from '@/components/ui/Layout';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatCurrencyCompact, formatDate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { monthLabel, ratio, sales360Api, type ActivityRow } from '@/modules/sales360';
import { STALE } from '@/providers/queryClient';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

interface Customer extends DocBase {
  customer_name: string;
  customer_type: string;
  customer_group?: string;
  territory?: string;
  mobile_no?: string;
  email_id?: string;
  disabled: 0 | 1;
}

interface AddressRow {
  name: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

const ACTIVITY_ICON: Record<ActivityRow['doctype'], IconName> = {
  'Sales Order': 'receipt-long',
  'Sales Invoice': 'description',
  'Payment Entry': 'payments',
};

/** Indian mobile numbers without a country code get +91 for WhatsApp links. */
function whatsappNumber(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

function SectionTitle({ title }: { title: string }) {
  return (
    <Text variant="heading" accessibilityRole="header">
      {title}
    </Text>
  );
}

export default function Customer360() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const modules = useSession((s) => s.context?.modules ?? []);
  const canReadAddress = useCan('Address', 'read');
  const canCreateSO = useCan('Sales Order', 'create');
  const canCollect = useCan('Payment Entry', 'create') && modules.includes('payments');

  const doc = useQuery({
    queryKey: ['doc', origin, 'Customer', name],
    queryFn: ({ signal }) => getDoc<Customer>('Customer', name, signal),
    staleTime: STALE.master,
  });
  const summary = useQuery({
    queryKey: ['sales360', 'customer', origin, name, company],
    queryFn: ({ signal }) => sales360Api.customerSummary(name, company, signal),
    enabled: doc.isSuccess,
  });
  const address = useQuery({
    queryKey: ['list', origin, 'Address', 'customer', name],
    queryFn: ({ signal }) =>
      getList<AddressRow>('Address', {
        fields: ['name', 'address_line1', 'address_line2', 'city', 'state', 'pincode'],
        filters: [
          ['Dynamic Link', 'link_doctype', '=', 'Customer'],
          ['Dynamic Link', 'link_name', '=', name],
        ],
        orderBy: 'is_primary_address desc, modified desc',
        limit: 1,
        signal,
      }),
    enabled: canReadAddress && doc.isSuccess,
    staleTime: STALE.master,
  });

  if (doc.isPending) return <SkeletonList />;
  if (doc.isError) return <ErrorView error={doc.error} onRetry={() => void doc.refetch()} />;
  const c = doc.data;
  const s = summary.data;
  const cur = s?.currency ?? null;
  const compact = (v: number) => formatCurrencyCompact(v, cur, prefs, 2);
  const addr = address.data?.data[0];
  const addrText = addr
    ? [addr.address_line1, addr.address_line2, addr.city, addr.state, addr.pincode]
        .filter(Boolean)
        .join(', ')
    : null;

  const contacts: { key: string; icon: IconName; label: string; url: string }[] = [];
  if (c.mobile_no) {
    contacts.push({
      key: 'call',
      icon: 'call',
      label: t('customers.call'),
      url: `tel:${c.mobile_no}`,
    });
    contacts.push({
      key: 'wa',
      icon: 'chat',
      label: t('customers.whatsapp'),
      url: `https://wa.me/${whatsappNumber(c.mobile_no)}`,
    });
  }
  if (c.email_id)
    contacts.push({
      key: 'mail',
      icon: 'mail-outline',
      label: t('customers.email'),
      url: `mailto:${c.email_id}`,
    });
  if (addrText)
    contacts.push({
      key: 'map',
      icon: 'directions',
      label: t('customers.directions'),
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addrText)}`,
    });

  const rec = s?.receivables;
  const creditShare = s && s.credit_limit > 0 && rec ? ratio(rec.outstanding, s.credit_limit) : 0;
  const showActions = !c.disabled && (canCreateSO || canCollect);
  const bookHref: Href = {
    pathname: '/order/catalogue',
    params: { customer: c.name, customer_name: c.customer_name },
  };
  const collectHref: Href = {
    pathname: '/collect',
    params: { customer: c.name, customer_name: c.customer_name },
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: '' }} />
      <Screen
        edges={[]}
        refreshing={doc.isRefetching || summary.isRefetching}
        onRefresh={() => {
          void doc.refetch();
          void summary.refetch();
        }}
        contentStyle={{ gap: spacing.section, paddingBottom: showActions ? 120 : spacing.xl }}>
        {/* Header */}
        <View style={styles.header}>
          <Avatar name={c.customer_name} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="title" selectable numberOfLines={2}>
              {c.customer_name}
            </Text>
            <Text variant="caption" tone="textMuted" numberOfLines={1}>
              {[c.customer_group, c.territory].filter(Boolean).join(' · ')}
            </Text>
            {c.name !== c.customer_name ? (
              <Text variant="mono" tone="textMuted" selectable>
                {c.name}
              </Text>
            ) : null}
          </View>
        </View>
        {c.disabled ? <Badge label={t('customers.disabled')} tone="neutral" /> : null}

        {/* Contact actions */}
        {contacts.length > 0 ? (
          <View style={styles.contactRow}>
            {contacts.map((a) => (
              <Pressable
                key={a.key}
                onPress={() => void Linking.openURL(a.url)}
                accessibilityRole="button"
                accessibilityLabel={a.label}
                style={({ pressed }) => [styles.contact, { opacity: pressed ? 0.7 : 1 }]}>
                <View style={[styles.contactIcon, { backgroundColor: colors.surfaceAlt }]}>
                  <Icon name={a.icon} tone="primary" />
                </View>
                <Text variant="caption">{a.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Outstanding vs credit limit */}
        {summary.isPending ? (
          <SkeletonList rows={2} />
        ) : summary.isError ? (
          <ErrorView error={summary.error} onRetry={() => void summary.refetch()} />
        ) : s ? (
          <>
            {rec ? (
              <View
                style={{
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: radius.lg,
                  padding: spacing.lg,
                  gap: 10,
                }}>
                <View style={styles.between}>
                  <View>
                    <Text variant="caption" tone="textMuted">
                      {t('customers.outstanding')}
                    </Text>
                    <Text variant="kpi">
                      {formatCurrency(rec.outstanding, cur, { ...prefs, currency_precision: 0 })}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="caption" tone="textMuted">
                      {t('customers.creditLimit')}
                    </Text>
                    <Text variant="bodyStrong">
                      {s.credit_limit > 0 ? compact(s.credit_limit) : '—'}
                    </Text>
                  </View>
                </View>
                {s.credit_limit > 0 ? (
                  <ProgressBar
                    value={creditShare}
                    color={
                      creditShare >= 0.9
                        ? colors.danger
                        : creditShare >= 0.75
                          ? colors.warning
                          : colors.primary
                    }
                    label={t('customers.creditLimit')}
                  />
                ) : (
                  <Text variant="caption" tone="textMuted">
                    {t('customers.noCreditLimit')}
                  </Text>
                )}
                {rec.overdue > 0 ? (
                  <Text variant="caption" tone="warning">
                    {t('customers.overdue', { value: compact(rec.overdue) })} ·{' '}
                    {t('customers.oldestOverdue', { count: rec.oldest_overdue_days })}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* AI insights — next phase */}
            <View style={{ gap: spacing.md }}>
              <SectionTitle title={t('customers.aiInsights')} />
              <ComingSoonRow title={t('customers.aiInsights')} hint={t('customers.aiHint')} ai />
            </View>

            {s.purchases.length > 0 ? (
              <View style={{ gap: spacing.md }}>
                <View style={styles.between}>
                  <SectionTitle title={t('customers.purchases')} />
                  {s.last_order_date ? (
                    <Text variant="caption" tone="textMuted">
                      {t('customers.lastOrder', { date: formatDate(s.last_order_date, prefs) })}
                    </Text>
                  ) : null}
                </View>
                <Bars
                  height={90}
                  points={s.purchases.map((p, i) => ({
                    key: p.month,
                    label: monthLabel(p.month, i18n.language),
                    value: p.value,
                    highlight: i === s.purchases.length - 1,
                    description: `${monthLabel(p.month, i18n.language)}: ${compact(p.value)}`,
                  }))}
                />
              </View>
            ) : null}

            <View style={{ gap: spacing.sm }}>
              <SectionTitle title={t('customers.activity')} />
              {s.activity.length === 0 ? (
                <EmptyView title={t('customers.noActivity')} icon="history" />
              ) : (
                s.activity.map((a, i) => (
                  <View key={`${a.doctype}:${a.name}`}>
                    {i > 0 ? <Divider inset={44} /> : null}
                    <Pressable
                      disabled={a.doctype !== 'Sales Order'}
                      onPress={() =>
                        router.push({ pathname: '/sales-order/[name]', params: { name: a.name } })
                      }
                      accessibilityRole={a.doctype === 'Sales Order' ? 'button' : undefined}
                      accessibilityLabel={`${a.doctype} ${a.name}, ${formatDate(a.date, prefs)}, ${formatCurrency(a.amount, cur, prefs)}, ${a.status}`}
                      style={styles.activity}>
                      <View style={[styles.activityIcon, { backgroundColor: colors.surfaceAlt }]}>
                        <Icon name={ACTIVITY_ICON[a.doctype]} size={18} tone="textMuted" />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {a.doctype}
                          {a.mode_of_payment ? ` · ${a.mode_of_payment}` : ''}
                        </Text>
                        <Text variant="caption" tone="textMuted" numberOfLines={1}>
                          <Text variant="mono" tone="textMuted" style={{ fontSize: 12 }}>
                            {a.name}
                          </Text>
                          {` · ${formatDate(a.date, prefs)}`}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text variant="bodyStrong">
                          {formatCurrency(a.amount, cur, { ...prefs, currency_precision: 0 })}
                        </Text>
                        <Badge label={a.status} tone={statusTone(a.status)} />
                      </View>
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}

        {addrText ? (
          <Text variant="caption" tone="textMuted" selectable>
            {addrText}
          </Text>
        ) : null}
      </Screen>

      {showActions ? (
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              padding: spacing.lg,
              gap: spacing.md,
            },
          ]}>
          {canCollect ? (
            <Button
              title={t('customers.collect')}
              icon="payments"
              variant="secondary"
              size="lg"
              onPress={() => router.push(collectHref)}
              style={{ flex: 1 }}
            />
          ) : null}
          {canCreateSO ? (
            <Button
              title={t('customers.bookOrder')}
              icon="add-shopping-cart"
              size="lg"
              onPress={() => router.push(bookHref)}
              style={{ flex: 1.4 }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  contactRow: { flexDirection: 'row', justifyContent: 'space-around' },
  contact: { alignItems: 'center', gap: 6, minWidth: 64, minHeight: 44 },
  contactIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  between: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 8,
  },
  activity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
  activityIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
