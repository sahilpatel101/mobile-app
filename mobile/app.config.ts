import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * White-label app config.
 *   APP_ENV = development | preview | production   (set per EAS build profile)
 *   CLIENT  = folder name under ./clients           (default: sanskar)
 * No secrets belong here: everything in `extra` is readable from the app bundle.
 */
type AppEnv = 'development' | 'preview' | 'production';

interface ClientConfig {
  key: string;
  name: string;
  slug: string;
  scheme: string;
  androidPackage: string;
  iosBundleId: string;
  primaryColor: string;
  primaryColorDark?: string;
  splashBackground: string;
  splashBackgroundDark: string;
  icon: string;
  adaptiveIconForeground: string;
  adaptiveIconBackground: string;
  adaptiveIconMonochrome: string;
  splashImage: string;
  splashImageDark?: string;
  splashImageWidth?: number;
  lockedServerUrl: string | null;
}

const APP_ENV: AppEnv = (['development', 'preview', 'production'] as const).includes(
  process.env.APP_ENV as AppEnv,
)
  ? (process.env.APP_ENV as AppEnv)
  : 'development';

const CLIENT = process.env.CLIENT ?? 'sanskar';
if (!/^[a-z0-9-]+$/.test(CLIENT)) {
  throw new Error(`Invalid CLIENT "${CLIENT}"`);
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const client: ClientConfig = require(`./clients/${CLIENT}/client.json`);

// Plain-HTTP (LAN dev bench) is allowed only in internal builds (development, preview); never production.
const allowInsecureHttp = APP_ENV !== 'production';

const suffix = APP_ENV === 'production' ? '' : `.${APP_ENV === 'development' ? 'dev' : 'preview'}`;
const nameSuffix =
  APP_ENV === 'production' ? '' : APP_ENV === 'development' ? ' (Dev)' : ' (Preview)';
const scheme =
  APP_ENV === 'production'
    ? client.scheme
    : `${client.scheme}-${APP_ENV === 'development' ? 'dev' : 'preview'}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: `${client.name}${nameSuffix}`,
  slug: client.slug,
  version: '1.0.0',
  orientation: 'portrait',
  icon: client.icon,
  scheme,
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'appVersion' },
  ios: {
    bundleIdentifier: `${client.iosBundleId}${suffix}`,
    supportsTablet: true,
    config: { usesNonExemptEncryption: false },
    // Plain-HTTP LAN benches are reachable only from internal (development/preview) builds.
    ...(allowInsecureHttp
      ? {
          infoPlist: {
            NSAppTransportSecurity: { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: true },
          },
        }
      : {}),
  },
  android: {
    package: `${client.androidPackage}${suffix}`,
    adaptiveIcon: {
      backgroundColor: client.splashBackground,
      foregroundImage: client.adaptiveIconForeground,
      backgroundImage: client.adaptiveIconBackground,
      monochromeImage: client.adaptiveIconMonochrome,
    },
    predictiveBackGestureEnabled: false,
    // Only what we use. INTERNET is added by default.
    permissions: [
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ],
    blockedPermissions: [
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: client.splashBackground,
        image: client.splashImage,
        imageWidth: client.splashImageWidth ?? 96,
        dark: {
          backgroundColor: client.splashBackgroundDark,
          image: client.splashImageDark ?? client.splashImage,
        },
      },
    ],
    ['expo-secure-store', { configureAndroidBackup: true }],
    'expo-localization',
    [
      'expo-location',
      {
        // Foreground only; the app never tracks in the background. Sent to ERPNext only with a
        // punch-in/out or a customer check-in the user taps (SECURITY_ARCHITECTURE: location).
        locationWhenInUsePermission:
          'Your location is attached to punch-in/out and customer check-ins you record, and shown on the My Location screen. It is never tracked in the background.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    ['expo-build-properties', { android: { usesCleartextTraffic: allowInsecureHttp } }],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    appEnv: APP_ENV,
    clientKey: client.key,
    brandName: client.name,
    primaryColor: client.primaryColor,
    primaryColorDark: client.primaryColorDark,
    lockedServerUrl: client.lockedServerUrl,
    // http:// servers are accepted only in internal builds (development, preview).
    allowInsecureHttp,
    eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
  },
});
