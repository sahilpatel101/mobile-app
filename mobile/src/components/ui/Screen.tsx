import type { PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { OfflineBanner } from '@/components/data/StateViews';
import { useTheme } from '@/theme/ThemeProvider';

interface ScreenProps {
  scroll?: boolean;
  /** Safe-area edges to pad. Screens under a native header only need bottom (or none). */
  edges?: Edge[];
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  keyboard?: boolean;
  showOffline?: boolean;
}

export function Screen({
  children,
  scroll = true,
  edges = [],
  refreshing,
  onRefresh,
  contentStyle,
  keyboard = false,
  showOffline = true,
}: PropsWithChildren<ScreenProps>) {
  const { colors, spacing } = useTheme();
  const padding: ViewStyle = { padding: spacing.lg, gap: spacing.lg };

  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[padding, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primaryFg}
            colors={[colors.primary]}
          />
        ) : undefined
      }>
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.background }}>
      {showOffline ? <OfflineBanner /> : null}
      {keyboard ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}
