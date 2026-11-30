import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { getList, type Filter } from '@/api/frappe';
import { buildListFilters, buildSearchFilters } from '@/modules/filters';
import { Badge } from '@/components/ui/Badge';
import { Divider, Chip, ListRow } from '@/components/ui/Layout';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import type { ModuleDescriptor } from '@/modules/registry';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';
import { EmptyView, ErrorView, SkeletonList } from './StateViews';

const PAGE_SIZE = 20;

interface DocListProps<T extends { name: string }> {
  module: ModuleDescriptor<T>;
  extraFilters?: Filter[];
  initialQuickFilter?: string | null;
  header?: React.ReactNode;
}

export function DocList<T extends { name: string }>({
  module: m,
  extraFilters,
  initialQuickFilter = null,
  header,
}: DocListProps<T>) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const company = useSession((s) => s.company);

  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<string | null>(initialQuickFilter);
  const debounced = useDebounced(search, 300);

  const filters = useMemo(
    () => buildListFilters(m, { quickFilter, company, extra: extraFilters }),
    [m, quickFilter, company, extraFilters],
  );
  const orFilters = useMemo(
    () => buildSearchFilters(m.searchFields, debounced),
    [m.searchFields, debounced],
  );

  const query = useInfiniteQuery({
    queryKey: ['list', origin, m.doctype, { filters, orFilters, orderBy: m.orderBy }],
    queryFn: ({ pageParam, signal }) =>
      getList<T>(m.doctype, {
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

  const onEndReached = useCallback(() => {
    if (query.hasNextPage && !query.isFetchingNextPage && !query.isError)
      void query.fetchNextPage();
  }, [query]);

  const renderItem = useCallback(
    ({ item }: { item: T }) => {
      const row = m.toRow(item, prefs);
      return (
        <ListRow
          title={row.title}
          subtitle={row.subtitle}
          meta={row.meta}
          onPress={() => router.push(m.detailHref(item.name))}
          right={
            <View style={styles.right}>
              {row.amount ? <Text variant="bodyStrong">{row.amount}</Text> : null}
              {row.badge ? <Badge label={row.badge.label} tone={row.badge.tone} /> : null}
            </View>
          }
        />
      );
    },
    [m, prefs, router],
  );

  const listHeader = (
    <View style={{ gap: spacing.md, padding: spacing.lg, backgroundColor: colors.background }}>
      {header}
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
      {m.quickFilters?.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm }}>
          <Chip
            label={t('common.all')}
            selected={quickFilter === null}
            onPress={() => setQuickFilter(null)}
          />
          {m.quickFilters.map((q) => (
            <Chip
              key={q.key}
              label={t(q.labelKey)}
              selected={quickFilter === q.key}
              onPress={() => setQuickFilter(quickFilter === q.key ? null : q.key)}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  let empty: React.ReactElement;
  if (query.isPending) empty = <SkeletonList />;
  else if (query.isError)
    empty = <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  else
    empty = <EmptyView title={debounced ? t('common.noResults') : t(m.emptyKey)} icon={m.icon} />;

  return (
    <FlashList
      data={rows}
      keyExtractor={(item) => item.name}
      renderItem={renderItem}
      ItemSeparatorComponent={() => <Divider inset={spacing.lg} />}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <ActivityIndicator style={{ padding: spacing.lg }} color={colors.primaryFg} />
        ) : query.isFetchNextPageError ? (
          <ErrorView error={query.error} onRetry={() => void query.fetchNextPage()} />
        ) : rows.length > PAGE_SIZE && !query.hasNextPage ? (
          <Text variant="caption" tone="textMuted" align="center" style={{ padding: spacing.lg }}>
            {t('common.endOfList')}
          </Text>
        ) : null
      }
      onEndReached={onEndReached}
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
      style={{ backgroundColor: colors.surface }}
    />
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 4 },
});
