import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { cardShadow, HIT_SIZE, type AccentName, type Palette } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export function Card({
  children,
  style,
  padded = true,
}: PropsWithChildren<{ style?: ViewStyle; padded?: boolean }>) {
  const { colors, radius, spacing, scheme } = useTheme();
  // Outer view carries the shadow (needs overflow visible); inner view clips rows to the corners.
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        cardShadow(scheme),
        style,
      ]}>
      <View
        style={{
          borderRadius: radius.lg,
          overflow: 'hidden',
          padding: padded ? spacing.lg : 0,
          gap: style?.gap,
        }}>
        {children}
      </View>
    </View>
  );
}

export function Section({
  title,
  action,
  children,
}: PropsWithChildren<{ title: string; action?: ReactNode }>) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.sectionHeader}>
        <Text variant="label" tone="textMuted" accessibilityRole="header" style={styles.upper}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** Label/value row for detail screens. */
export function Field({ label, value }: { label: string; value?: ReactNode }) {
  const { spacing, colors } = useTheme();
  if (value === undefined || value === null || value === '') return null;
  return (
    <View
      style={[styles.field, { paddingVertical: spacing.sm, borderBottomColor: colors.border }]}
      accessible
      accessibilityLabel={
        typeof value === 'string' || typeof value === 'number' ? `${label}: ${value}` : label
      }>
      <Text variant="caption" tone="textMuted" style={styles.fieldLabel}>
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text style={styles.fieldValue} selectable>
          {value}
        </Text>
      ) : (
        <View style={styles.fieldValue}>{value}</View>
      )}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string;
  meta?: string;
  right?: ReactNode;
  icon?: IconName;
  iconTone?: keyof Palette;
  /** Renders the icon inside a tinted rounded tile (settings style). */
  iconAccent?: AccentName;
  onPress?: () => void;
  chevron?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}

export function ListRow({
  title,
  subtitle,
  meta,
  right,
  icon,
  iconTone = 'textMuted',
  iconAccent,
  onPress,
  chevron = !!onPress,
  testID,
  accessibilityLabel,
}: ListRowProps) {
  const { colors, spacing, accents, radius } = useTheme();
  const content = (
    <View
      style={[
        styles.row,
        { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
      ]}>
      {icon && iconAccent ? (
        <View
          style={[
            styles.iconTile,
            { backgroundColor: accents[iconAccent].bg, borderRadius: radius.md },
          ]}>
          <Icon name={icon} color={accents[iconAccent].fg} size={19} />
        </View>
      ) : icon ? (
        <Icon name={icon} tone={iconTone} size={22} />
      ) : null}
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="textMuted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? (
          <Text variant="caption" tone="textMuted" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-right" tone="textMuted" size={18} /> : null}
    </View>
  );
  if (!onPress) return <View testID={testID}>{content}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, meta].filter(Boolean).join(', ')}
      onPress={onPress}
      android_ripple={{ color: colors.surfaceAlt }}
      style={({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceAlt : colors.surface })}>
      {content}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
        marginLeft: inset,
      }}
    />
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={{
        minHeight: 34,
        justifyContent: 'center',
        paddingHorizontal: spacing.md,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? colors.primaryFg : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
      }}>
      <Text variant="label" tone={selected ? 'primary' : 'textMuted'}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  tone = 'primary',
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  tone?: keyof Palette;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} tone={tone} size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  upper: { textTransform: 'uppercase', letterSpacing: 0.5 },
  field: { flexDirection: 'row', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  fieldLabel: { flex: 2, paddingTop: 2 },
  fieldValue: { flex: 3 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: HIT_SIZE + 12 },
  rowText: { flex: 1, gap: 2 },
  iconTile: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  iconBtn: {
    minWidth: HIT_SIZE,
    minHeight: HIT_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
