import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { toast } from '@/components/ui/Toast';
import { useCan, useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

interface Action {
  key: string;
  label: string;
  icon: IconName;
  href?: Href;
  soon?: string;
}

/** Permission-gated quick actions. Shared by the Home quick-action row and the FAB. */
export function useQuickActions(): Action[] {
  const { t } = useTranslation();
  const modules = useSession((s) => s.context?.modules ?? []);
  const canCustomer = useCan('Customer', 'create');
  const canOrder = useCan('Sales Order', 'create');
  const canCollect = useCan('Payment Entry', 'create') && modules.includes('payments');
  // Spec order: Order · Check in · Collect · Customer.
  const out: Action[] = [];
  if (canOrder)
    out.push({
      key: 'order',
      label: t('fab.bookOrder'),
      icon: 'add-shopping-cart',
      href: '/order/catalogue',
    });
  out.push({
    key: 'checkin',
    label: t('fab.checkin'),
    icon: 'where-to-vote',
    soon: t('home.checkInSoon'),
  });
  if (canCollect)
    out.push({ key: 'collect', label: t('fab.collect'), icon: 'payments', href: '/collect' });
  if (canCustomer)
    out.push({
      key: 'customer',
      label: t('fab.newCustomer'),
      icon: 'person-add-alt',
      href: '/customer/new',
    });
  return out;
}

export function runAction(router: ReturnType<typeof useRouter>, a: Action) {
  if (a.href) router.push(a.href);
  else if (a.soon) toast(a.soon);
}

/** Indigo 56px FAB (bolt) → bottom sheet with quick actions. Customers and Orders tabs only. */
export function QuickActionsFab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const actions = useQuickActions();
  const [open, setOpen] = useState(false);
  if (actions.length === 0) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('fab.open')}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: colors.primary,
            opacity: pressed ? 0.85 : 1,
            right: spacing.xl,
            bottom: spacing.xl,
          },
        ]}>
        <Icon name="bolt" size={26} color={colors.onPrimary} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('fab.title')}>
        <View style={{ gap: spacing.sm }}>
          {actions.map((a) => (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              onPress={() => {
                setOpen(false);
                runAction(router, a);
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: pressed ? colors.surfaceStrong : colors.surfaceAlt,
                  borderRadius: radius.lg,
                },
              ]}>
              <Icon name={a.icon} tone="primary" />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {a.label}
              </Text>
              {a.soon ? (
                <Text variant="caption" tone="textMuted">
                  {t('common.comingSoon')}
                </Text>
              ) : (
                <Icon name="chevron-right" tone="textMuted" />
              )}
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 6px 16px rgba(30, 13, 75, 0.28)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
  },
});
