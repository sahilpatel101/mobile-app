import Constants from 'expo-constants';

export type AppEnv = 'development' | 'preview' | 'production';

interface Extra {
  appEnv?: AppEnv;
  clientKey?: string;
  brandName?: string;
  primaryColor?: string;
  primaryColorDark?: string;
  lockedServerUrl?: string | null;
  allowInsecureHttp?: boolean;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** Build-time configuration (from app.config.ts). Contains no secrets. */
export const env = {
  appEnv: extra.appEnv ?? 'development',
  clientKey: extra.clientKey ?? 'sanskar',
  brandName: extra.brandName ?? 'ERP Mobile',
  primaryColor: extra.primaryColor ?? '#1E0D4B',
  primaryColorDark: extra.primaryColorDark ?? '#4B3A8F',
  // Only a non-empty string counts (web manifests may serialise null differently).
  lockedServerUrl:
    typeof extra.lockedServerUrl === 'string' && extra.lockedServerUrl.trim()
      ? extra.lockedServerUrl.trim()
      : null,
  allowInsecureHttp: extra.allowInsecureHttp === true,
  appVersion: Constants.expoConfig?.version ?? '0.0.0',
  scheme: (Array.isArray(Constants.expoConfig?.scheme)
    ? Constants.expoConfig?.scheme[0]
    : Constants.expoConfig?.scheme) as string | undefined,
  /** Highest mobile API contract this build understands (see erp_mobile_api). */
  supportedApiVersion: 1,
  requestTimeoutMs: 20_000,
} as const;

export const isDev = env.appEnv === 'development';
