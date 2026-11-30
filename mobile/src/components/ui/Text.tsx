import {
  StyleSheet,
  Text as RNText,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { hasMarkup, plainText } from '@/lib/text';
import { fonts, type Palette, type TypographyVariant } from '@/theme/tokens';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: keyof Pick<
    Palette,
    | 'text'
    | 'textMuted'
    | 'primary'
    | 'danger'
    | 'success'
    | 'warning'
    | 'info'
    | 'onPrimary'
    | 'accent'
  >;
  align?: 'left' | 'center' | 'right';
}

/** Custom fonts carry their weight in the file: map fontWeight → Figtree family. */
function familyFor(weight: TextStyle['fontWeight']): string | undefined {
  switch (String(weight)) {
    case '400':
    case 'normal':
      return fonts.regular;
    case '500':
      return fonts.medium;
    case '600':
      return fonts.semibold;
    case '700':
    case '800':
    case '900':
    case 'bold':
      return fonts.bold;
    default:
      return undefined;
  }
}

/** Safety net: server strings sometimes carry HTML (`<br>`, `<b>`, `&amp;`); never render it raw. */
function clean(children: React.ReactNode): React.ReactNode {
  if (typeof children === 'string') return hasMarkup(children) ? plainText(children) : children;
  if (Array.isArray(children))
    return children.map((c) => (typeof c === 'string' && hasMarkup(c) ? plainText(c) : c));
  return children;
}

export function Text({
  variant = 'body',
  tone = 'text',
  align,
  style,
  children,
  ...rest
}: AppTextProps) {
  const { colors, typography } = useTheme();
  let flat: TextStyle =
    (StyleSheet.flatten([
      typography[variant] as TextStyle,
      { color: tone === 'primary' ? colors.primaryFg : colors[tone], textAlign: align },
      style,
    ] as StyleProp<TextStyle>) as TextStyle | undefined) ?? {};
  const family = variant !== 'mono' ? familyFor(flat.fontWeight) : undefined;
  if (family) flat = { ...flat, fontFamily: family, fontWeight: undefined };
  return (
    <RNText maxFontSizeMultiplier={1.6} style={flat} {...rest}>
      {clean(children)}
    </RNText>
  );
}
