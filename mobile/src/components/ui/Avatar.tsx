import { Image } from 'expo-image';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : '';
  return (first + last).toUpperCase();
}

/** User picture, or initials on a surface3 circle (design spec). */
export function Avatar({
  name,
  uri,
  size = 44,
}: {
  name: string | null | undefined;
  uri?: string | null;
  size?: number;
}) {
  const { colors } = useTheme();
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={style}
        accessibilityIgnoresInvertColors
        accessibilityLabel={name ?? undefined}
      />
    );
  }
  return (
    <View
      style={[
        style,
        { backgroundColor: colors.surfaceStrong, alignItems: 'center', justifyContent: 'center' },
      ]}
      accessibilityLabel={name ?? undefined}>
      <Text
        style={{
          color: colors.text,
          fontSize: size * 0.36,
          lineHeight: size * 0.46,
          fontWeight: '600',
        }}
        maxFontSizeMultiplier={1}>
        {initials(name)}
      </Text>
    </View>
  );
}
