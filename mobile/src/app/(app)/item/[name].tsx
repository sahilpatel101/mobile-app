import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { getConnection } from '@/api/client';
import { stripHtml } from '@/api/errors';
import { getDoc, getList, type DocBase } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Badge } from '@/components/ui/Badge';
import { Card, Divider, Field, ListRow, Section } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { STALE } from '@/providers/queryClient';
import { useCan } from '@/stores/session';

interface Item extends DocBase {
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom: string;
  description?: string;
  brand?: string;
  image?: string;
  is_stock_item: 0 | 1;
  has_variants: 0 | 1;
  disabled: 0 | 1;
}

interface BinRow {
  name: string;
  warehouse: string;
  actual_qty: number;
  projected_qty: number;
  reserved_qty: number;
}

interface PriceRow {
  name: string;
  price_list: string;
  price_list_rate: number;
  currency: string;
  uom?: string;
}

export default function ItemDetail() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { t } = useTranslation();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const canReadBin = useCan('Bin', 'read');
  const canReadPrice = useCan('Item Price', 'read');

  const doc = useQuery({
    queryKey: ['doc', origin, 'Item', name],
    queryFn: ({ signal }) => getDoc<Item>('Item', name, signal),
    staleTime: STALE.master,
  });

  const stock = useQuery({
    queryKey: ['list', origin, 'Bin', name],
    queryFn: ({ signal }) =>
      getList<BinRow>('Bin', {
        fields: ['name', 'warehouse', 'actual_qty', 'projected_qty', 'reserved_qty'],
        filters: [['item_code', '=', name]],
        orderBy: 'actual_qty desc',
        limit: 50,
        signal,
      }),
    enabled: canReadBin && doc.data?.is_stock_item === 1,
    staleTime: STALE.transaction,
  });

  const prices = useQuery({
    queryKey: ['list', origin, 'Item Price', name],
    queryFn: ({ signal }) =>
      getList<PriceRow>('Item Price', {
        fields: ['name', 'price_list', 'price_list_rate', 'currency', 'uom'],
        filters: [
          ['item_code', '=', name],
          ['selling', '=', 1],
        ],
        orderBy: 'price_list asc',
        limit: 20,
        signal,
      }),
    enabled: canReadPrice && doc.isSuccess,
    staleTime: STALE.master,
  });

  if (doc.isPending) return <SkeletonList />;
  if (doc.isError) return <ErrorView error={doc.error} onRetry={() => void doc.refetch()} />;
  const item = doc.data;
  const imageUri = item.image
    ? item.image.startsWith('http')
      ? item.image
      : `${getConnection().origin}${item.image}`
    : null;

  return (
    <Screen edges={['bottom']} refreshing={doc.isRefetching} onRefresh={() => void doc.refetch()}>
      <Stack.Screen options={{ title: item.item_name }} />
      {imageUri ? (
        <Image
          source={{
            uri: imageUri,
            headers: {
              Authorization: `Bearer ${getConnection().tokens.current?.accessToken ?? ''}`,
            },
          }}
          style={{ width: '100%', aspectRatio: 1.6, borderRadius: 12 }}
          contentFit="contain"
          accessibilityLabel={item.item_name}
        />
      ) : null}
      <View style={{ gap: 6 }}>
        <Text variant="title" selectable>
          {item.item_name}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text tone="textMuted" selectable>
            {item.item_code}
          </Text>
          {item.has_variants ? <Badge label="Template" tone="info" /> : null}
          {item.disabled ? <Badge label="Disabled" tone="neutral" /> : null}
        </View>
      </View>

      <Card>
        <Field label={t('items.fields.item_group')} value={item.item_group} />
        <Field label={t('items.fields.stock_uom')} value={item.stock_uom} />
        <Field label={t('items.fields.brand')} value={item.brand} />
        <Field
          label={t('items.fields.is_stock_item')}
          value={item.is_stock_item ? t('common.yes') : t('common.no')}
        />
        <Field
          label={t('items.fields.description')}
          value={item.description ? stripHtml(item.description) : undefined}
        />
      </Card>

      {canReadBin && item.is_stock_item ? (
        <Section title={t('items.stock')}>
          <Card padded={false}>
            {stock.isPending ? (
              <SkeletonList rows={2} />
            ) : stock.isError ? (
              <ErrorView error={stock.error} onRetry={() => void stock.refetch()} />
            ) : stock.data.data.length === 0 ? (
              <EmptyView title={t('items.noStock')} icon="inbox" />
            ) : (
              stock.data.data.map((b, i) => (
                <View key={b.name}>
                  {i > 0 ? <Divider inset={16} /> : null}
                  <ListRow
                    title={b.warehouse}
                    subtitle={`${t('items.projectedQty')}: ${formatNumber(b.projected_qty, 2, prefs)} · ${t('items.reservedQty')}: ${formatNumber(b.reserved_qty, 2, prefs)}`}
                    right={
                      <Text
                        variant="bodyStrong"
                        accessibilityLabel={`${t('items.actualQty')} ${b.actual_qty}`}>
                        {formatNumber(b.actual_qty, 2, prefs)} {item.stock_uom}
                      </Text>
                    }
                  />
                </View>
              ))
            )}
          </Card>
        </Section>
      ) : null}

      {canReadPrice ? (
        <Section title={t('items.prices')}>
          <Card padded={false}>
            {prices.isPending ? (
              <SkeletonList rows={1} />
            ) : prices.isError ? (
              <ErrorView error={prices.error} onRetry={() => void prices.refetch()} />
            ) : prices.data.data.length === 0 ? (
              <EmptyView title={t('items.noPrices')} icon="sell" />
            ) : (
              prices.data.data.map((p, i) => (
                <View key={p.name}>
                  {i > 0 ? <Divider inset={16} /> : null}
                  <ListRow
                    title={p.price_list}
                    subtitle={p.uom}
                    right={
                      <Text variant="bodyStrong">
                        {formatCurrency(p.price_list_rate, p.currency, prefs)}
                      </Text>
                    }
                  />
                </View>
              ))
            )}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
