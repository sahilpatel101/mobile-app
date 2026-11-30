import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export interface BarPoint {
  key: string;
  label: string;
  value: number;
  /** Accessible / tooltip text, e.g. "Mon: ₹81K". */
  description: string;
  highlight?: boolean;
}

/** Minimal bar chart (no chart library): surface3 bars, highlighted bar in primary. */
export function Bars({ points, height = 120 }: { points: BarPoint[]; height?: number }) {
  const { colors, radius } = useTheme();
  const max = Math.max(...points.map((p) => p.value), 0);
  return (
    <View style={[styles.chart, { height: height + 24 }]}>
      {points.map((p) => {
        const h = max > 0 ? Math.max(4, Math.round((p.value / max) * height)) : 4;
        return (
          <View key={p.key} style={styles.col} accessible accessibilityLabel={p.description}>
            <View
              style={{
                height: h,
                width: '64%',
                borderRadius: radius.sm,
                backgroundColor: p.highlight ? colors.primary : colors.surfaceStrong,
              }}
            />
            <Text
              variant="caption"
              tone={p.highlight ? 'text' : 'textMuted'}
              style={p.highlight ? { fontWeight: '700' } : undefined}>
              {p.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
});
