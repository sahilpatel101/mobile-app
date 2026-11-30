export interface Palette {
  /** Screen background (spec: bg). */
  background: string;
  /** Cards and sheets — same as background; separated by thin `border` lines. */
  surface: string;
  /** Inputs, chips, soft cards (spec: surface2). */
  surfaceAlt: string;
  /** Bar-chart bars, avatar background (spec: surface3). */
  surfaceStrong: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  /** Primary as text/icon colour: same as primary in light; lightened in dark for AA contrast. */
  primaryFg: string;
  onPrimary: string;
  primarySoft: string;
  /** AI sparkle icon only. */
  accent: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  neutralSoft: string;
  overlay: string;
  /** Toast pill. */
  toast: string;
  onToast: string;
}

type BasePalette = Omit<Palette, 'primary' | 'primaryFg' | 'onPrimary' | 'primarySoft'>;

/** Sales360 design spec v3 §1. text/textMuted on background meet WCAG AA (≥ 4.5:1). */
export const lightPalette: BasePalette = {
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceAlt: '#F4F5F7',
  surfaceStrong: '#E7E8EE',
  border: '#ECEDF1',
  text: '#0B1A2E',
  textMuted: '#5E6270',
  accent: '#0E7F7F',
  danger: '#B42318',
  dangerSoft: '#FDECEA',
  success: '#13733C',
  successSoft: '#E6F4EA',
  warning: '#8F5400',
  warningSoft: '#FFF3E0',
  info: '#175CD3',
  infoSoft: '#E8F0FE',
  neutralSoft: '#F4F5F7',
  overlay: 'rgba(11,26,46,0.45)',
  toast: '#0B1A2E',
  onToast: '#FFFFFF',
};

export const darkPalette: BasePalette = {
  background: '#0A1220',
  surface: '#0A1220',
  surfaceAlt: '#16233A',
  surfaceStrong: '#1E2E4A',
  border: '#22324D',
  text: '#E8EEF6',
  textMuted: '#97A5B9',
  accent: '#20B2AA',
  danger: '#FF8A80',
  dangerSoft: '#3A1A1A',
  success: '#5BD08A',
  successSoft: '#14301F',
  warning: '#F2B451',
  warningSoft: '#3A2A0E',
  info: '#84ADFF',
  infoSoft: '#16233D',
  neutralSoft: '#16233A',
  overlay: 'rgba(0,0,0,0.6)',
  toast: '#E8EEF6',
  onToast: '#0A1220',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32, section: 22 } as const;
/** Buttons 14, cards 18, hero 20, sheets 28 (top). */
export const radius = { sm: 8, md: 14, lg: 18, xl: 20, sheet: 28, pill: 999 } as const;

/** Soft tints kept for icon tiles. `fg` keeps ≥ 4.5:1 contrast on `bg`. */
export type AccentName = 'blue' | 'green' | 'amber' | 'violet' | 'teal' | 'rose';
export type Accents = Record<AccentName, { bg: string; fg: string }>;

const lightAccents: Accents = {
  blue: { bg: '#F4F5F7', fg: '#1E0D4B' },
  green: { bg: '#F4F5F7', fg: '#13733C' },
  amber: { bg: '#F4F5F7', fg: '#8F5400' },
  violet: { bg: '#F4F5F7', fg: '#1E0D4B' },
  teal: { bg: '#F4F5F7', fg: '#0E7F7F' },
  rose: { bg: '#F4F5F7', fg: '#B42318' },
};

const darkAccents: Accents = {
  blue: { bg: '#16233A', fg: '#C9C0F2' },
  green: { bg: '#16233A', fg: '#5BD08A' },
  amber: { bg: '#16233A', fg: '#F2B451' },
  violet: { bg: '#16233A', fg: '#C9C0F2' },
  teal: { bg: '#16233A', fg: '#20B2AA' },
  rose: { bg: '#16233A', fg: '#FF8A80' },
};

export function getAccents(scheme: 'light' | 'dark'): Accents {
  return scheme === 'dark' ? darkAccents : lightAccents;
}

/** Minimal style: no shadows, cards are separated by thin borders. */
export function cardShadow(_scheme: 'light' | 'dark') {
  return {};
}

/** Figtree 400/500/600/700 + IBM Plex Mono 500 (loaded in app/_layout.tsx). */
export const fonts = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  mono: 'IBMPlexMono_500Medium',
} as const;

// Custom fonts: the weight lives in the font file, so fontWeight stays 'normal' (Android picks
// the family by name and would otherwise synthesise bold).
export const typography = {
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17 },
  kpi: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28 },
  hero: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36 },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18 },
};
export type TypographyVariant = keyof typeof typography;

/** Minimum touch target (Apple HIG 44pt / Material 48dp). */
export const HIT_SIZE = 44;

// ---- colour helpers -------------------------------------------------------

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]) {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const [l1, l2] = [luminance(ca), luminance(cb)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Mix `hex` toward white by `t` (0…1). */
export function lighten(hex: string, t: number): string {
  const c = parseHex(hex);
  if (!c) return hex;
  const h = (v: number) =>
    Math.round(v + (255 - v) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${h(c[0])}${h(c[1])}${h(c[2])}`;
}

/** Brand colour usable as text/icons on `bg` (≥ 4.5:1), lightening it in steps if needed. */
export function readableOn(hex: string, bg: string): string {
  let out = hex;
  for (let t = 0.1; contrastRatio(out, bg) < 4.5 && t <= 1; t += 0.1) out = lighten(hex, t);
  return out;
}

export function withAlpha(hex: string, alpha: number): string {
  const c = parseHex(hex);
  if (!c) return hex;
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

export function isValidHex(hex: string | null | undefined): hex is string {
  return !!hex && parseHex(hex) !== null;
}

export const DEFAULT_PRIMARY = '#1E0D4B';
export const DEFAULT_PRIMARY_DARK = '#4B3A8F';

/** `brandDark` is the brand colour for dark mode (spec: #4B3A8F); falls back to `brand`. */
export function buildPalette(scheme: 'light' | 'dark', brand: string, brandDark?: string): Palette {
  const base = scheme === 'dark' ? darkPalette : lightPalette;
  const wanted = scheme === 'dark' && isValidHex(brandDark) ? brandDark : brand;
  const primary = isValidHex(wanted) ? wanted : DEFAULT_PRIMARY;
  const onPrimary = contrastRatio(primary, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#0B0F17';
  return {
    ...base,
    primary,
    primaryFg: scheme === 'dark' ? readableOn(primary, base.background) : primary,
    onPrimary,
    primarySoft: withAlpha(primary, scheme === 'dark' ? 0.22 : 0.12),
  };
}
