import * as WebBrowser from 'expo-web-browser';
import { Platform, Text, View } from 'react-native';

// Browser preview only: the OAuth popup lands here and hands the code back to the opener window.
// Native builds receive the redirect through the app's URL scheme and never render this screen.
if (Platform.OS === 'web') WebBrowser.maybeCompleteAuthSession();

export default function OAuthCallback() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>Signing in…</Text>
    </View>
  );
}
