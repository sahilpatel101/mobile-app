import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { logger } from '@/lib/logger';
import { serverKey } from '@/lib/url';
import type { TokenSet } from './oauth';

/**
 * Tokens live ONLY in the OS keystore (iOS Keychain / Android Keystore).
 * One entry per server origin, so multiple ERPNext sites can be configured.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const keyFor = (origin: string) => `tokens.${serverKey(origin)}`;

/**
 * Browser preview (development only — store builds are native): the keystore doesn't exist on
 * the web, so tokens live in sessionStorage and disappear when the tab closes.
 */
const web = Platform.OS === 'web';
const session = () => (globalThis as { sessionStorage?: Storage }).sessionStorage;
const store = {
  get: (k: string) =>
    web ? Promise.resolve(session()?.getItem(k) ?? null) : SecureStore.getItemAsync(k, OPTIONS),
  set: (k: string, v: string) =>
    web ? Promise.resolve(session()?.setItem(k, v)) : SecureStore.setItemAsync(k, v, OPTIONS),
  del: (k: string) =>
    web ? Promise.resolve(session()?.removeItem(k)) : SecureStore.deleteItemAsync(k, OPTIONS),
};

export async function loadTokens(origin: string): Promise<TokenSet | null> {
  try {
    const raw = await store.get(keyFor(origin));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TokenSet;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') return null;
    return parsed;
  } catch (e) {
    logger.warn('tokenStore.load failed', e);
    return null;
  }
}

export async function saveTokens(origin: string, tokens: TokenSet): Promise<void> {
  // id_token is intentionally not stored (large and unused).
  const { accessToken, refreshToken, expiresAt, scope } = tokens;
  await store.set(keyFor(origin), JSON.stringify({ accessToken, refreshToken, expiresAt, scope }));
}

export async function clearTokens(origin: string): Promise<void> {
  try {
    await store.del(keyFor(origin));
  } catch (e) {
    logger.warn('tokenStore.clear failed', e);
  }
}
