import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/Icon';
import { isModuleVisible } from '@/modules/registry';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

/** Active tab: primary colour + surface2 pill behind the icon (design spec §2). */
function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 3,
        borderRadius: 16,
        backgroundColor: focused ? colors.surfaceAlt : 'transparent',
      }}>
      <Icon name={name} size={22} color={focused ? colors.primaryFg : colors.textMuted} />
    </View>
  );
}

const icon = (name: IconName) =>
  function TabBarIcon({ focused }: { focused: boolean }) {
    return <TabIcon name={name} focused={focused} />;
  };

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const ctx = useSession((s) => s.context);

  // Hidden tabs keep their route but lose the tab button (href: null).
  const hide = (key: 'sales_orders' | 'customers') =>
    isModuleVisible(ctx, key) ? {} : { href: null };

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primaryFg,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          height: Platform.OS === 'ios' ? 88 : 68,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 11.5, fontFamily: fonts.semibold, marginTop: 2 },
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTitleStyle: { color: colors.text, fontFamily: fonts.bold, fontSize: 20 },
        headerTitleAlign: 'left',
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.home'), headerShown: false, tabBarIcon: icon('home') }}
      />
      <Tabs.Screen
        name="customers"
        options={{ title: t('tabs.customers'), tabBarIcon: icon('groups'), ...hide('customers') }}
      />
      <Tabs.Screen
        name="copilot"
        options={{ title: t('tabs.copilot'), tabBarIcon: icon('auto-awesome') }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: t('tabs.orders'),
          tabBarIcon: icon('receipt-long'),
          ...hide('sales_orders'),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: t('tabs.more'), headerShown: false, tabBarIcon: icon('menu') }}
      />
      {/* Item list stays reachable from More → Items & stock, but has no tab of its own. */}
      <Tabs.Screen name="items" options={{ title: t('items.title'), href: null }} />
    </Tabs>
  );
}
