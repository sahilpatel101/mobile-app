import { Alert, Platform } from 'react-native';

/**
 * Cross-platform dialogs. React Native Web's Alert is a no-op, so the browser preview
 * (development only) falls back to the browser's own dialogs.
 */
export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') {
    globalThis.alert?.([title, message].filter(Boolean).join('\n\n'));
    return;
  }
  Alert.alert(title, message);
}

export function confirmAsync(opts: {
  title: string;
  message: string;
  okText: string;
  cancelText: string;
  destructive?: boolean;
}): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.(`${opts.title}\n\n${opts.message}`) ?? false);
  }
  return new Promise((resolve) =>
    Alert.alert(opts.title, opts.message, [
      { text: opts.cancelText, style: 'cancel', onPress: () => resolve(false) },
      {
        text: opts.okText,
        style: opts.destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]),
  );
}
