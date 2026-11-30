import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { EmptyView } from '@/components/data/StateViews';
import { MapPreview } from '@/components/location/MapPreview';
import { osmPageUrl } from '@/components/location/osm';
import { Button } from '@/components/ui/Button';
import { Card, Divider, Field, ListRow, Section } from '@/components/ui/Layout';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { getCurrentLocation, LocationError, type CurrentLocation } from '@/lib/location';
import { useTheme } from '@/theme/ThemeProvider';
import { cardShadow } from '@/theme/tokens';

function mapsUrl(l: CurrentLocation): string {
  const ll = `${l.latitude.toFixed(6)},${l.longitude.toFixed(6)}`;
  if (Platform.OS === 'ios') return `https://maps.apple.com/?ll=${ll}&q=${ll}`;
  if (Platform.OS === 'android') return `geo:${ll}?q=${ll}`;
  return osmPageUrl(l.latitude, l.longitude);
}

export default function LocationScreen() {
  const { t, i18n } = useTranslation();
  const { colors, radius, spacing, accents, scheme } = useTheme();

  const loc = useQuery({
    queryKey: ['device-location'],
    queryFn: getCurrentLocation,
    networkMode: 'always', // GPS works offline
    retry: false,
    staleTime: 30_000,
    gcTime: 60_000,
  });

  const errorCode = loc.error instanceof LocationError ? loc.error.code : 'unavailable';
  const data = loc.data;
  const accuracy = data?.accuracy != null ? Math.round(data.accuracy) : null;
  const quality =
    accuracy == null ? null : accuracy <= 20 ? 'good' : accuracy <= 100 ? 'fair' : 'poor';
  const qualityAccent = quality === 'good' ? 'green' : quality === 'fair' ? 'amber' : 'rose';

  let updated = '';
  if (data) {
    try {
      updated = new Date(data.timestamp).toLocaleTimeString(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      updated = new Date(data.timestamp).toISOString().slice(11, 19);
    }
  }

  return (
    <Screen refreshing={loc.isRefetching} onRefresh={() => void loc.refetch()}>
      {loc.isPending ? (
        <Card>
          <EmptyView title={t('location.finding')} icon="my-location" />
        </Card>
      ) : loc.isError ? (
        <Card>
          <EmptyView
            title={t(`location.errors.${errorCode}`)}
            icon={errorCode === 'denied' ? 'lock-outline' : 'location-disabled'}
            action={
              <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
                <Button
                  title={t('location.tryAgain')}
                  icon="refresh"
                  onPress={() => void loc.refetch()}
                />
                {errorCode === 'denied' && Platform.OS !== 'web' ? (
                  <Button
                    title={t('location.openSettings')}
                    variant="secondary"
                    icon="settings"
                    onPress={() => void Linking.openSettings()}
                  />
                ) : null}
              </View>
            }
          />
        </Card>
      ) : data ? (
        <>
          {/* Map */}
          <View
            style={[
              styles.mapCard,
              { borderRadius: radius.xl, borderColor: colors.border },
              cardShadow(scheme),
            ]}>
            <View style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
              <MapPreview
                latitude={data.latitude}
                longitude={data.longitude}
                accuracy={data.accuracy}
                height={300}
              />
            </View>
            {accuracy != null && quality ? (
              <View
                style={[
                  styles.accuracyPill,
                  { backgroundColor: accents[qualityAccent].bg, borderRadius: radius.pill },
                ]}
                accessibilityLabel={`${t('location.accuracy')}: ±${accuracy} m`}>
                <Icon name="radio-button-checked" color={accents[qualityAccent].fg} size={12} />
                <Text
                  variant="caption"
                  style={{ color: accents[qualityAccent].fg, fontWeight: '700' }}>
                  {t(`location.quality.${quality}`)} · ±{accuracy} m
                </Text>
              </View>
            ) : null}
          </View>

          {/* Where am I */}
          <Card padded={false}>
            <ListRow
              icon="place"
              iconAccent="rose"
              title={data.address[0] ?? t('location.currentLocation')}
              subtitle={
                data.address.length > 1
                  ? data.address.slice(1).join(', ')
                  : `${data.latitude.toFixed(5)}, ${data.longitude.toFixed(5)}`
              }
            />
          </Card>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              title={t('location.refresh')}
              icon="my-location"
              onPress={() => void loc.refetch()}
              loading={loc.isRefetching}
              style={{ flex: 1 }}
            />
            <Button
              title={t('location.openInMaps')}
              icon="map"
              variant="secondary"
              onPress={() => void Linking.openURL(mapsUrl(data))}
              style={{ flex: 1 }}
            />
          </View>

          <Section title={t('location.details')}>
            <Card>
              <Field label={t('location.latitude')} value={data.latitude.toFixed(6)} />
              <Field label={t('location.longitude')} value={data.longitude.toFixed(6)} />
              {accuracy != null ? (
                <Field label={t('location.accuracy')} value={`± ${accuracy} m`} />
              ) : null}
              {data.altitude != null ? (
                <Field label={t('location.altitude')} value={`${Math.round(data.altitude)} m`} />
              ) : null}
              <Field label={t('location.updated')} value={updated} />
            </Card>
          </Section>

          <Divider />
          <View style={styles.note}>
            <Icon name="verified-user" tone="textMuted" size={16} />
            <Text variant="caption" tone="textMuted" style={{ flex: 1 }}>
              {t('location.privacyNote')}
            </Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mapCard: { borderWidth: StyleSheet.hairlineWidth },
  accuracyPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
