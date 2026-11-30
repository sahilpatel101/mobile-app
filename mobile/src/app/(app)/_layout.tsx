import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ToastHost } from '@/components/ui/Toast';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.primaryFg,
          headerTitleStyle: { color: colors.text, fontFamily: fonts.semibold },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="customer/[name]" options={{ title: t('customers.title') }} />
        <Stack.Screen
          name="customer/new"
          options={{ title: t('customers.new'), presentation: 'modal' }}
        />
        <Stack.Screen name="item/[name]" options={{ title: t('items.title') }} />
        <Stack.Screen name="sales-order/[name]" options={{ title: t('salesOrders.title') }} />
        <Stack.Screen
          name="sales-order/new"
          options={{ title: t('salesOrders.new'), presentation: 'modal' }}
        />
        <Stack.Screen name="order/catalogue" options={{ title: t('catalogue.title') }} />
        <Stack.Screen name="order/cart" options={{ title: t('cart.title') }} />
        <Stack.Screen name="order/placed" options={{ title: t('orderPlaced.title') }} />
        <Stack.Screen name="collect/index" options={{ title: t('collect.title') }} />
        <Stack.Screen name="collect/receipt" options={{ title: t('receipt.title') }} />
        <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
        <Stack.Screen name="targets" options={{ title: t('targets.title') }} />
        <Stack.Screen name="hr/checkin" options={{ title: t('hr.checkin.title') }} />
        <Stack.Screen name="hr/attendance" options={{ title: t('hr.attendance.title') }} />
        <Stack.Screen
          name="hr/attendance-request"
          options={{ title: t('hr.attendanceRequest.title') }}
        />
        <Stack.Screen name="hr/leave" options={{ title: t('hr.leave.title') }} />
        <Stack.Screen name="hr/leave-apply" options={{ title: t('hr.leave.apply') }} />
        <Stack.Screen name="hr/holidays" options={{ title: t('hr.holidays.title') }} />
        <Stack.Screen name="hr/expenses" options={{ title: t('hr.expense.title') }} />
        <Stack.Screen name="hr/expense-new" options={{ title: t('hr.expense.new') }} />
        <Stack.Screen name="beat/index" options={{ title: t('beat.title') }} />
        <Stack.Screen name="beat/new" options={{ title: t('beat.new') }} />
        <Stack.Screen name="manager/team" options={{ title: t('manager.team') }} />
        <Stack.Screen name="manager/approvals" options={{ title: t('manager.approvals') }} />
        <Stack.Screen name="location" options={{ title: t('location.title') }} />
        <Stack.Screen
          name="company"
          options={{ title: t('more.switchCompany'), presentation: 'modal' }}
        />
      </Stack>
      {/* Above the tab bar on tab screens; screens with a bottom action bar still read fine. */}
      <ToastHost />
    </View>
  );
}
