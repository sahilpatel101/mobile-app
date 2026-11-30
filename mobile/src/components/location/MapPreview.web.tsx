import { createElement } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { osmEmbedUrl } from './osm';

/** Web preview: same OpenStreetMap embed in an iframe (react-native-webview has no web support). */
export function MapPreview({
  latitude,
  longitude,
  accuracy,
  height = 280,
}: {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  height?: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ height, backgroundColor: colors.surfaceAlt }}>
      {createElement('iframe', {
        src: osmEmbedUrl(latitude, longitude, accuracy ?? 50),
        title: 'Map',
        style: { border: 0, width: '100%', height: '100%' },
        loading: 'lazy',
        referrerPolicy: 'no-referrer',
      })}
    </View>
  );
}
