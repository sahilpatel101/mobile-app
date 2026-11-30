import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { getList, type Filter } from '@/api/frappe';
import { EmptyView, ErrorView, OfflineBanner, SkeletonList } from '@/components/data/StateViews';
import { QuickActionsFab } from '@/components/sales/QuickActionsFab';
import { Badge, statusTone } from '@/components/ui/Badge';
import { Chip, Divider } from '@/components/ui/Layout';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { formatCurrency, formatDate } from '@/lib/format';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import { buildSearchFilters } from '@/modules/filters';
import { salesOrdersModule as m, type SalesOrderRow } from '@/modules/registry';
import { ORDER_TABS, orderTabFilters, type OrderTab } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const PAGE_SIZE = 20;
// Old dashboard deep links (?filter=draft|to_deliver) map onto the new tabs.
const LEGACY: Record<string, OrderTab> = {
  draft: 'draft',
  to_deliver: 'to_deliver',
  completed: 'delivered',
};

export default function OrdersTab() {
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const [tab, setTab] = useState<OrderTab>((filter && LEGACY[filter]) || 'all');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);

  const filters = useMemo<Filter[]>(
    () => [...orderTabFilters(tab), ...(company ? [['company', '=', company] as Filter] : [])],
    [tab, company],
  );
  const orFilters = useMemo(() => buildSearchFilters(m.searchFields, debounced), [debounced]);

  const query = useInfiniteQuery({
    queryKey: ['list', origin, m.doctype, { filters, orFilters, orderBy: m.orderBy }],
    queryFn: ({ pageParam, signal }) =>
      getList<SalesOrderRow>(m.doctype, {
        fields: m.listFields,
        filters,
        orFilters,
        orderBy: m.orderBy,
        start: pageParam,
        limit: PAGE_SIZE,
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasNextPage ? last.start + last.data.length : undefined),
    staleTime: m.staleTime,
  });
  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);

  const renderItem = useCallback(
    ({ item: so }: { item: SalesOrderRow }) => {
      const status = so.docstatus === 0 ? 'Draft' : so.status;
      const title = so.customer_name || so.customer;
      return (
        <Pressable
          onPress={() => router.push(m.detailHref(so.name))}
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${so.name}, ${formatDate(so.transaction_date, prefs)}, ${formatCurrency(so.grand_total, so.currency, prefs)}, ${status}`}
          style={({ pressed }) => [
            styles.row,
            {
              paddingHorizontal: spacing.lg,
              backgroundColor: pressed ? colors.surfaceAlt : colors.background,
            },
          ]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {title}
            </Text>
            <Text variant="caption" tone="textMuted" numberOfLines={1}>
              <Text variant="mono" tone="textMuted" style={{ fontSize: 12 }}>
                {so.name}
              </Text>
              {` · ${formatDate(so.transaction_date, prefs)}`}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 3 }}>
            <Text variant="bodyStrong">
              {formatCurrency(so.grand_total, so.currency, { ...prefs, currency_precision: 0 })}
            </Text>
            <Badge label={status} tone={statusTone(status)} />
          </View>
        </Pressable>
      );
    },
    [colors, prefs, router, spacing.lg],
  );

  let empty: React.ReactElement;
  if (query.isPending) empty = <SkeletonList />;
  else if (query.isError)
    empty = <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  else
    empty = (
      <EmptyView
        title={debounced ? t('common.noResults') : t('orders.empty')}
        icon="receipt-long"
      />
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <FlashList
        data={rows}
        keyExtractor={(so) => so.name}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <Divider inset={spacing.lg} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, paddingVertical: spacing.sm }}>
            <View style={{ paddingHorizontal: spacing.lg }}>
              <TextField
                value={search}
                onChangeText={setSearch}
                placeholder={t(m.searchPlaceholderKey)}
                accessibilityLabel={t('common.search')}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
              {ORDER_TABS.map((k) => (
                <Chip
                  key={k}
                  label={t(`orders.tabs.${k}`)}
                  selected={tab === k}
                  onPress={() => setTab(k)}
                />
              ))}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator style={{ padding: spacing.lg }} color={colors.primaryFg} />
          ) : query.isFetchNextPageError ? (
            <ErrorView error={query.error} onRetry={() => void query.fetchNextPage()} />
          ) : (
            <View style={{ height: 96 }} />
          )
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage && !query.isError)
            void query.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching && !query.isFetchingNextPage}
            onRefresh={() => void query.refetch()}
            tintColor={colors.primaryFg}
            colors={[colors.primary]}
          />
        }
      />
      <QuickActionsFab />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10 },
});
