import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { Avatar } from '@/components/ui/Avatar';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useOrigin } from '@/lib/hooks';
import { isModuleVisible } from '@/modules/registry';
import { sales360Api } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

/** Roles every Frappe user has; never shown as the "job title". */
const GENERIC_ROLES = new Set(['All', 'Guest', 'Desk User']);

function primaryRole(roles: string[]): string | null {
  const r = roles.filter((x) => !GENERIC_ROLES.has(x));
  return (
    r.find((x) => x === 'System Manager') ??
    r.find((x) => x.startsWith('Sales') && x.endsWith('Manager')) ??
    r.find((x) => x.startsWith('Sales')) ??
    r[0] ??
    null
  );
}

interface Child {
  key: string;
  icon: IconName;
  label: string;
  href: Href;
  badge?: number;
}

interface Group {
  key: string;
  icon: IconName;
  label: string;
  /** Children shown when the group is opened; a hint replaces them when the module can't be used. */
  children: Child[];
  hint?: string;
}

function ChildRow({ child, onPress }: { child: Child; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={child.badge ? `${child.label}, ${child.badge}` : child.label}
      style={({ pressed }) => [
        styles.child,
        { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' },
      ]}>
      <Icon name={child.icon} size={20} tone="primary" />
      <Text variant="body" style={{ flex: 1 }}>
        {child.label}
      </Text>
      {child.badge ? (
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Text variant="caption" tone="onPrimary" style={{ fontWeight: '700' }}>
            {child.badge}
          </Text>
        </View>
      ) : null}
      <Icon name="chevron-right" tone="textMuted" size={20} />
    </Pressable>
  );
}

/** Module row that opens its options right below it (accordion). */
function ModuleGroup({
  group,
  open,
  onToggle,
  onNavigate,
}: {
  group: Group;
  open: boolean;
  onToggle: () => void;
  onNavigate: (href: Href) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const count = group.children.reduce((n, c) => n + (c.badge ?? 0), 0);
  return (
    <Animated.View layout={LinearTransition.duration(180)}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={group.label}
        accessibilityHint={t(open ? 'moreMenu.collapse' : 'moreMenu.expand', { name: group.label })}
        style={({ pressed }) => [
          styles.row,
          {
            paddingHorizontal: spacing.xs,
            backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
          },
        ]}>
        <Icon name={group.icon} tone={open ? 'primary' : 'textMuted'} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {group.label}
        </Text>
        {!open && count > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.primary }]}>
            <Text variant="caption" tone="onPrimary" style={{ fontWeight: '700' }}>
              {count}
            </Text>
          </View>
        ) : null}
        <Icon name={open ? 'expand-less' : 'expand-more'} tone="textMuted" size={24} />
      </Pressable>
      {open ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          style={[styles.children, { borderLeftColor: colors.border, marginBottom: spacing.sm }]}>
          {group.hint ? (
            <Text variant="caption" tone="textMuted" style={{ paddingVertical: 12 }}>
              {group.hint}
            </Text>
          ) : (
            group.children.map((c) => (
              <ChildRow key={c.key} child={c} onPress={() => onNavigate(c.href)} />
            ))
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export default function MoreScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const origin = useOrigin();
  const ctx = useSession((s) => s.context);
  const company = useSession((s) => s.company);
  const [open, setOpen] = useState<string | null>(null);

  const isManager =
    !!ctx &&
    (ctx.employee?.is_team_lead === true ||
      ctx.roles.some((r) => r === 'Sales Manager' || r === 'System Manager'));
  const approvals = useQuery({
    queryKey: ['sales360', 'approvals', origin, company],
    queryFn: ({ signal }) => sales360Api.approvals(company, signal),
    enabled: isManager,
  });

  if (!ctx) return null;
  const emp = ctx.employee;
  const hr = ctx.modules.includes('hr');
  const beat = ctx.modules.includes('beat_plan');
  const noEmp = t('moreMenu.noEmployee');
  const c = (key: string, icon: IconName, href: Href, badge?: number): Child => ({
    key,
    icon,
    label: t(`moreMenu.children.${key}`),
    href,
    badge,
  });

  const groups: Group[] = [];
  if (isModuleVisible(ctx, 'sales_orders'))
    groups.push({
      key: 'targets',
      icon: 'track-changes',
      label: t('moreMenu.targets'),
      hint: emp?.sales_person ? undefined : emp ? t('moreMenu.noSalesPerson') : noEmp,
      children: [
        c('targetsMonth', 'calendar-view-month', {
          pathname: '/targets',
          params: { period: 'month' },
        }),
        c('targetsYear', 'insights', { pathname: '/targets', params: { period: 'year' } }),
      ],
    });
  if (hr) {
    groups.push({
      key: 'attendance',
      icon: 'event-available',
      label: t('moreMenu.attendance'),
      hint: emp ? undefined : noEmp,
      children: [
        c('checkin', 'fingerprint', '/hr/checkin'),
        c('attendanceCalendar', 'calendar-month', '/hr/attendance'),
        c('attendanceRequest', 'edit-calendar', '/hr/attendance-request'),
      ],
    });
    groups.push({
      key: 'leave',
      icon: 'beach-access',
      label: t('moreMenu.leave'),
      hint: emp ? undefined : noEmp,
      children: [
        c('leaveBalance', 'pie-chart-outline', '/hr/leave'),
        c('leaveApply', 'add-circle-outline', '/hr/leave-apply'),
        c('holidays', 'celebration', '/hr/holidays'),
      ],
    });
    groups.push({
      key: 'expenses',
      icon: 'receipt',
      label: t('moreMenu.expenses'),
      hint: emp ? undefined : noEmp,
      children: [
        c('expenseSummary', 'account-balance-wallet', '/hr/expenses'),
        c('expenseNew', 'add-card', '/hr/expense-new'),
      ],
    });
  }
  if (beat)
    groups.push({
      key: 'beatPlan',
      icon: 'route',
      label: t('moreMenu.beatPlan'),
      hint: emp ? undefined : noEmp,
      children: [c('beatToday', 'today', '/beat'), c('beatNew', 'add-location-alt', '/beat/new')],
    });

  const manager: Group | null = isManager
    ? {
        key: 'manager',
        icon: 'supervisor-account',
        label: t('moreMenu.managerWorkspace'),
        children: [
          c('team', 'groups', '/manager/team'),
          c('approvals', 'task-alt', '/manager/approvals', approvals.data?.count || undefined),
        ],
      }
    : null;

  const links: Child[] = [];
  if (isModuleVisible(ctx, 'items'))
    links.push({ key: 'items', icon: 'inventory-2', label: t('moreMenu.items'), href: '/items' });
  links.push({
    key: 'location',
    icon: 'my-location',
    label: t('more.myLocation'),
    href: '/location',
  });
  links.push({
    key: 'settings',
    icon: 'settings',
    label: t('moreMenu.settings'),
    href: '/settings',
  });

  const role = primaryRole(ctx.roles);
  const toggle = (key: string) => setOpen((o) => (o === key ? null : key));
  const go = (href: Href) => router.push(href);

  return (
    <Screen
      edges={['top']}
      refreshing={approvals.isRefetching}
      onRefresh={isManager ? () => void approvals.refetch() : undefined}
      contentStyle={{ padding: spacing.xl, gap: spacing.section }}>
      <Text variant="title" accessibilityRole="header">
        {t('tabs.more')}
      </Text>

      <View
        style={styles.profile}
        accessible
        accessibilityLabel={[ctx.full_name, role, company].filter(Boolean).join(', ')}>
        <Avatar name={ctx.full_name} uri={ctx.image} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" numberOfLines={1}>
            {ctx.full_name}
          </Text>
          <Text variant="caption" tone="textMuted" numberOfLines={1}>
            {[emp?.designation ?? role, company].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="caption" tone="textMuted" numberOfLines={1}>
            {ctx.email ?? ctx.user}
          </Text>
        </View>
      </View>

      {manager ? (
        <View
          style={{
            backgroundColor: colors.surfaceAlt,
            borderRadius: radius.lg,
            paddingHorizontal: spacing.md,
          }}>
          <ModuleGroup
            group={manager}
            open={open === 'manager'}
            onToggle={() => toggle('manager')}
            onNavigate={go}
          />
        </View>
      ) : null}

      <View>
        {groups.map((g, i) => (
          <View key={g.key}>
            {i > 0 ? <Divider inset={40} /> : null}
            <ModuleGroup
              group={g}
              open={open === g.key}
              onToggle={() => toggle(g.key)}
              onNavigate={go}
            />
          </View>
        ))}
      </View>

      <View>
        {links.map((l, i) => (
          <View key={l.key}>
            {i > 0 ? <Divider inset={40} /> : null}
            <Pressable
              onPress={() => go(l.href)}
              accessibilityRole="button"
              accessibilityLabel={l.label}
              style={({ pressed }) => [
                styles.row,
                {
                  paddingHorizontal: spacing.xs,
                  backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
                },
              ]}>
              <Icon name={l.icon} tone="textMuted" />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {l.label}
              </Text>
              <Icon name="chevron-right" tone="textMuted" size={20} />
            </Pressable>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 },
  children: { marginLeft: 15, paddingLeft: 20, borderLeftWidth: 2 },
  child: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingRight: 4 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
