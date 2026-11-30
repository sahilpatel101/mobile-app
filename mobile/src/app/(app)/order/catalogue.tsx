import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyView, ErrorView, OfflineBanner, SkeletonList } from '@/components/data/StateViews';
import { useCustomerParam } from '@/components/sales/CustomerPicker';
import { QtyStepper } from '@/components/sales/QtyStepper';
import { Icon } from '@/components/ui/Icon';
import { Chip, Divider } from '@/components/ui/Layout';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import { sales360Api, type CatalogueItem } from '@/modules/sales360';
import { cartSummary, useCart } from '@/stores/cart';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function CatalogueScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const canCreate = useCan('Sales Order', 'create');
  const { customer, customerName, picker } = useCustomerParam();

  const start = useCart((s) => s.start);
  const lines = useCart((s) => s.lines);
  const setQty = useCart((s) => s.setQty);
  useEffect(() => {
    if (customer) start(customer, customerName ?? customer, company);
  }, [customer, customerName, company, start]);

  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const txt = useDebounced(search, 300);

  const query = useInfiniteQuery({
    queryKey: ['sales360', 'catalogue', origin, company, customer, group, txt],
    queryFn: ({ pageParam, signal }) =>
      sales360Api.catalogue({ company, customer, itemGroup: group, txt, start: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.has_more ? last.start + last.items.length : undefined),
    enabled: !!customer && canCreate,
  });
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const currency = query.data?.pages[0]?.currency ?? null;
  // Server sends the category list with the first page of an unsearched query.
  const groups = query.data?.pages[0]?.groups ?? [];

  const summary = cartSummary(lines);

  const renderItem = ({ item }: { item: CatalogueItem }) => {
    const qty = lines[item.item_code]?.qty ?? 0;
    const out = item.available_qty !== null && item.available_qty <= 0;
    const meta = {
      item_code: item.item_code,
      item_name: item.item_name,
      uom: item.stock_uom,
      price: item.price_list_rate,
    };
    return (
      <View style={[styles.row, { paddingHorizontal: spacing.lg }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {item.item_name}
          </Text>
          <Text variant="mono" tone="textMuted" style={{ fontSize: 12 }}>
            {item.item_code}
          </Text>
          <Text variant="label">
            {item.price_list_rate !== null
              ? `${formatCurrency(item.price_list_rate, currency, prefs)} ${t('catalogue.perUom', { uom: item.stock_uom })}`
              : t('catalogue.noPrice')}
          </Text>
          <View style={styles.metaRow}>
            {item.available_qty !== null ? (
              <Text variant="caption" tone={out ? 'danger' : 'success'}>
                {out
                  ? t('catalogue.outOfStock')
                  : t('catalogue.inStock', { qty: formatNumber(item.available_qty, 0, prefs) })}
              </Text>
            ) : null}
            {item.scheme ? (
              <Text variant="caption" tone="primary" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('catalogue.scheme', { name: item.scheme })}
              </Text>
            ) : null}
          </View>
        </View>
        <QtyStepper label={item.item_name} value={qty} onChange={(q) => setQty(meta, q)} />
      </View>
    );
  };

  let empty: React.ReactElement | null = null;
  if (!customer) empty = null;
  else if (query.isPending) empty = <SkeletonList />;
  else if (query.isError)
    empty = <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  else empty = <EmptyView title={t('catalogue.empty')} icon="inventory-2" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: customerName ?? t('catalogue.title') }} />
      <OfflineBanner />
      {!canCreate ? (
        <EmptyView title={t('common.notPermitted')} icon="lock-outline" />
      ) : (
        <FlashList
          data={items}
          keyExtractor={(i) => i.item_code}
          renderItem={renderItem}
          extraData={lines}
          ItemSeparatorComponent={() => <Divider inset={spacing.lg} />}
          ListHeaderComponent={
            <View style={{ gap: spacing.md, paddingVertical: spacing.md }}>
              <View style={{ paddingHorizontal: spacing.lg }}>
                <TextField
                  value={search}
                  onChangeText={setSearch}
                  placeholder={t('catalogue.searchPlaceholder')}
                  accessibilityLabel={t('common.search')}
                  autoCorrect={false}
                  returnKeyType="search"
                />
              </View>
              {groups.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
                  <Chip
                    label={t('catalogue.allGroups')}
                    selected={group === null}
                    onPress={() => setGroup(null)}
                  />
                  {groups.map((g) => (
                    <Chip
                      key={g}
                      label={g}
                      selected={group === g}
                      onPress={() => setGroup(group === g ? null : g)}
                    />
                  ))}
                </ScrollView>
              ) : null}
              <Text variant="caption" tone="textMuted" style={{ paddingHorizontal: spacing.lg }}>
                {t('catalogue.indicative')}
              </Text>
            </View>
          }
          ListEmptyComponent={empty}
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <ActivityIndicator style={{ padding: spacing.lg }} color={colors.primaryFg} />
            ) : (
              <View style={{ height: 110 }} />
            )
          }
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}

      {/* Sticky cart bar */}
      {summary.count > 0 ? (
        <View
          style={[
            styles.cartWrap,
            { paddingBottom: Math.max(insets.bottom, spacing.md), paddingHorizontal: spacing.lg },
          ]}>
          <Pressable
            onPress={() => router.push('/order/cart')}
            accessibilityRole="button"
            accessibilityLabel={`${t('catalogue.viewCart')}, ${t('catalogue.cartBar', { count: summary.count, value: formatCurrency(summary.estimate, currency, prefs) })}`}
            style={({ pressed }) => [
              styles.cartBar,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.lg,
                opacity: pressed ? 0.9 : 1,
              },
            ]}>
            <Icon name="shopping-cart" color={colors.onPrimary} />
            <Text variant="bodyStrong" tone="onPrimary" style={{ flex: 1 }} numberOfLines={1}>
              {t('catalogue.cartBar', {
                count: summary.count,
                value: formatCurrency(summary.estimate, currency, {
                  ...prefs,
                  currency_precision: 0,
                }),
              })}
            </Text>
            <Text variant="bodyStrong" tone="onPrimary">
              {t('catalogue.viewCart')}
            </Text>
            <Icon name="chevron-right" color={colors.onPrimary} />
          </Pressable>
        </View>
      ) : null}
      {picker}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  metaRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  cartWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  cartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 16,
  },
});
