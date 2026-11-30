import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

const DURATION_MS = 2600;

interface ToastState {
  message: string | null;
  seq: number;
  show: (message: string) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  seq: 0,
  show: (message) => set((s) => ({ message, seq: s.seq + 1 })),
  hide: () => set({ message: null }),
}));

/** Imperative helper for mutation callbacks: toast('SO-… created in ERPNext'). */
export function toast(message: string) {
  useToast.getState().show(message);
}

/** Dark pill at the bottom, 2.6 s (design spec §4). Mount once per navigator. */
export function ToastHost({ bottomOffset = 90 }: { bottomOffset?: number }) {
  const { colors, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const message = useToast((s) => s.message);
  const seq = useToast((s) => s.seq);
  const hide = useToast((s) => s.hide);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(hide, DURATION_MS);
    return () => clearTimeout(t);
  }, [message, seq, hide]);

  if (!message) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + bottomOffset }]}>
      <Animated.View
        key={seq}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(180)}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[styles.pill, { backgroundColor: colors.toast, borderRadius: radius.pill }]}>
        <Text variant="label" style={{ color: colors.onToast }} align="center">
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  pill: { paddingHorizontal: 18, paddingVertical: 12, maxWidth: 420 },
});
