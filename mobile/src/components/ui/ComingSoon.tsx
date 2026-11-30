import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Placeholder for features planned in a later phase (AI, HR, manager workspace). */
export function ComingSoonRow({
  title,
  hint,
  ai = false,
  icon,
}: {
  title: string;
  hint?: string;
  ai?: boolean;
  icon?: IconName;
}) {
  const { t } = useTranslation();
  const { colors, radius, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${t('common.comingSoon')}`}
      style={[
        styles.row,
        {
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.lg,
          padding: spacing.lg,
          gap: spacing.md,
        },
      ]}>
      <Icon
        name={icon ?? (ai ? 'auto-awesome' : 'schedule')}
        color={ai ? colors.accent : colors.textMuted}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" tone="textMuted">
          {hint ?? t('common.comingSoonHint')}
        </Text>
      </View>
      <Text variant="caption" tone="textMuted">
        {t('common.comingSoon')}
      </Text>
    </View>
  );
}

export function ComingSoonScreen({
  title,
  hint,
  icon,
}: {
  title: string;
  hint: string;
  icon: IconName;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={[
        styles.center,
        { padding: spacing.xxl, gap: spacing.md, backgroundColor: colors.background },
      ]}>
      <View style={[styles.badge, { backgroundColor: colors.surfaceAlt }]}>
        <Icon name={icon} size={30} color={colors.accent} />
      </View>
      <Text variant="heading" align="center" accessibilityRole="header">
        {title}
      </Text>
      <Text tone="textMuted" align="center">
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
