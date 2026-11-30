import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';

import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';

/** Material icons (design spec: Material Symbols Rounded, 22px — closest set bundled with Expo). */
export type IconName = ComponentProps<typeof MaterialIcons>['name'];

export function Icon({
  name,
  size = 22,
  tone = 'text',
  color,
}: {
  name: IconName;
  size?: number;
  tone?: keyof Palette;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <MaterialIcons
      name={name}
      size={size}
      color={color ?? (tone === 'primary' ? colors.primaryFg : colors[tone])}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
