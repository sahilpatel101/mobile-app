import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { getList } from '@/api/frappe';
import { EmptyView, ErrorView, OfflineBanner, SkeletonList } from '@/components/data/StateViews';
import { QuickActionsFab } from '@/components/sales/QuickActionsFab';
import { Avatar } from '@/components/ui/Avatar';
import { Divider } from '@/components/ui/Layout';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { formatCurrencyCompact } from '@/lib/format';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import { buildListFilters, buildSearchFilters } from '@/modules/filters';
import { customersModule as m, type CustomerRow } from '@/modules/registry';
import { sales360Api } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const PAGE_SIZE = 20;

export default function CustomersTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);
  const currency = useSession(
    (s) => s.context?.companies.find((c) => c.name === s.company)?.default_currency ?? null,
  );
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);

  const filters = useMemo(() => buildListFilters(m, { quickFilter: null, company }), [company]);
  const orFilters = useMemo(() => buildSearchFilters(m.searchFields, debounced), [debounced]);

  const query = useInfiniteQuery({
    queryKey: ['list', origin, m.doctype, { filters, orFilters, orderBy: m.orderBy }],
    queryFn: ({ pageParam, signal }) =>
      getList<CustomerRow>(m.doctype, {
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
  const names = useMemo(() => rows.slice(0, 100).map((r) => r.name), [rows]);

  // Receivables per visible customer (server caps at 100); hidden when the user can't read invoices.
  const balances = useQuery({
    queryKey: ['sales360', 'balances', origin, company, names],
    queryFn: ({ signal }) => sales360Api.balances(names, company, signal),
    enabled: names.length > 0,
    placeholderData: (prev) => prev,
  });

  const onEndReached = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage && !query.isError)
      void query.fetchNextPage();
  }, [query]);

  const renderItem = useCallback(
    ({ item }: { item: CustomerRow }) => {
      const bal = balances.data?.[item.name];
      const title = item.customer_name || item.name;
      const subtitle = [item.territory, item.customer_group].filter(Boolean).join(' · ');
      return (
        <Pressable
          onPress={() => router.push(m.detailHref(item.name))}
          accessibilityRole="button"
          accessibilityLabel={[
            title,
            subtitle,
            bal
              ? `${t('customers.outstanding')} ${formatCurrencyCompact(bal.outstanding, currency, prefs)}`
              : null,
            bal?.overdue
              ? t('customers.overdue', {
                  value: formatCurrencyCompact(bal.overdue, currency, prefs),
                })
              : null,
          ]
            .filter(Boolean)
            .join(', ')}
          style={({ pressed }) => [
            styles.row,
            {
              paddingHorizontal: spacing.lg,
              backgroundColor: pressed ? colors.surfaceAlt : colors.background,
            },
          ]}>
          <Avatar name={title} size={42} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {title}
            </Text>
            <Text variant="caption" tone="textMuted" numberOfLines={1}>
              {subtitle || item.mobile_no || item.name}
            </Text>
          </View>
          {bal && bal.outstanding > 0 ? (
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text variant="bodyStrong">
                {formatCurrencyCompact(bal.outstanding, currency, prefs, 2)}
              </Text>
              {bal.overdue > 0 ? (
                <Text variant="caption" tone="warning">
                  {t('customers.overdue', {
                    value: formatCurrencyCompact(bal.overdue, currency, prefs, 2),
                  })}
                </Text>
              ) : null}
            </View>
          ) : null}
          {item.disabled ? (
            <Text variant="caption" tone="textMuted">
              {t('customers.disabled')}
            </Text>
          ) : null}
        </Pressable>
      );
    },
    [balances.data, colors, currency, prefs, router, spacing.lg, t],
  );

  let empty: React.ReactElement;
  if (query.isPending) empty = <SkeletonList />;
  else if (query.isError)
    empty = <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  else
    empty = <EmptyView title={debounced ? t('common.noResults') : t(m.emptyKey)} icon="groups" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <FlashList
        data={rows}
        keyExtractor={(item) => item.name}
        renderItem={renderItem}
        extraData={balances.data}
        ItemSeparatorComponent={() => <Divider inset={spacing.lg + 54} />}
        ListHeaderComponent={
          <View style={{ padding: spacing.lg, paddingTop: spacing.sm }}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder={t(m.searchPlaceholderKey)}
              accessibilityLabel={t('common.search')}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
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
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching && !query.isFetchingNextPage}
            onRefresh={() => {
              void query.refetch();
              void balances.refetch();
            }}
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
