import { Image } from 'expo-image';

import { env } from '@/lib/env';
import { useTheme } from '@/theme/ThemeProvider';

const LIGHT = require('../../../assets/images/brand-logo.png');
const DARK = require('../../../assets/images/brand-logo-dark.png');
const RATIO = 402 / 114;

/** Client wordmark; white variant in dark mode. */
export function Logo({ width = 160 }: { width?: number }) {
  const { scheme } = useTheme();
  return (
    <Image
      source={scheme === 'dark' ? DARK : LIGHT}
      style={{ width, height: width / RATIO }}
      contentFit="contain"
      accessibilityLabel={env.brandName}
      accessibilityIgnoresInvertColors
    />
  );
}
