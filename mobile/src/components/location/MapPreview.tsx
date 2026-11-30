import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { useTheme } from '@/theme/ThemeProvider';
import { osmEmbedUrl } from './osm';

/** Native map: OpenStreetMap embed in a WebView (no API key). Links stay inside the map frame. */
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
  const [loading, setLoading] = useState(true);
  const uri = osmEmbedUrl(latitude, longitude, accuracy ?? 50);
  return (
    <View style={{ height, backgroundColor: colors.surfaceAlt }}>
      <WebView
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        onLoadEnd={() => setLoading(false)}
        // Only the OSM embed may load; nothing navigates away from it.
        originWhitelist={['https://www.openstreetmap.org', 'https://*.openstreetmap.org']}
        onShouldStartLoadWithRequest={(req) =>
          req.url.startsWith('https://www.openstreetmap.org/export/embed.html')
        }
        javaScriptEnabled
        setSupportMultipleWindows={false}
        accessibilityLabel="Map"
      />
      {loading ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <ActivityIndicator color={colors.primaryFg} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
