import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { HIT_SIZE } from '@/theme/tokens';

/** − qty + control. At 0 it collapses to a single "+" button. */
export function QtyStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (q: number) => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const btn = (icon: 'add' | 'remove', next: number, a11y: string) => (
    <Pressable
      onPress={() => onChange(next)}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={4}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: value > 0 || icon === 'remove' ? colors.surfaceAlt : colors.primary,
          borderRadius: radius.md,
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <Icon
        name={icon}
        size={20}
        color={value > 0 || icon === 'remove' ? colors.primaryFg : colors.onPrimary}
      />
    </Pressable>
  );
  if (value <= 0) return btn('add', 1, t('catalogue.increase', { item: label }));
  return (
    <View style={styles.row} accessibilityLabel={t('catalogue.qtyOf', { item: label })}>
      {btn('remove', value - 1, t('catalogue.decrease', { item: label }))}
      <Text variant="bodyStrong" align="center" style={styles.qty} accessibilityLiveRegion="polite">
        {value}
      </Text>
      {btn('add', value + 1, t('catalogue.increase', { item: label }))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  btn: { width: HIT_SIZE, height: HIT_SIZE, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 32 },
});
