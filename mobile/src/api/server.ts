import axios from 'axios';

import { env } from '@/lib/env';
import { toAppError } from './errors';

/** Response of erp_mobile_api.api.config.get_mobile_config (guest). */
export interface MobileConfig {
  api_version: number;
  frappe_major_version: number;
  erpnext_installed: boolean;
  enabled: boolean;
  oauth: { client_id: string | null; scopes: string[]; redirect_uris: string[] };
  branding: { app_title: string | null; logo_url: string | null; primary_color: string | null };
  min_app_version: string | null;
  privacy_policy_url?: string | null;
  enabled_modules: string[];
}

export type ServerCheckError =
  'unreachable' | 'not_frappe' | 'app_missing' | 'unsupported_version' | 'disabled' | 'api_too_new';

export class ServerCheckFailure extends Error {
  constructor(
    readonly reason: ServerCheckError,
    readonly detail?: string,
  ) {
    super(reason);
    this.name = 'ServerCheckFailure';
  }
}

const TIMEOUT = 12_000;
/** This app targets Frappe/ERPNext v16 only (project decision 2026-11-25). */
export const SUPPORTED_FRAPPE_MAJOR = 16;

/**
 * Verifies that `origin` is a Frappe v16 site with erp_mobile_api installed and enabled.
 * This is the "trusted server" gate before any credentials are entered.
 */
export async function checkServer(origin: string): Promise<MobileConfig> {
  try {
    const ping = await axios.get<{ message?: string }>(`${origin}/api/method/ping`, {
      timeout: TIMEOUT,
      headers: { Accept: 'application/json' },
    });
    if (ping.data?.message !== 'pong') throw new ServerCheckFailure('not_frappe');
  } catch (e) {
    if (e instanceof ServerCheckFailure) throw e;
    const err = toAppError(e);
    if (err.kind === 'network' || err.kind === 'timeout') {
      throw new ServerCheckFailure('unreachable', err.message);
    }
    throw new ServerCheckFailure('not_frappe');
  }

  let cfg: MobileConfig;
  try {
    const res = await axios.get<{ data: MobileConfig }>(
      `${origin}/api/v2/method/erp_mobile_api.api.config.get_mobile_config`,
      { timeout: TIMEOUT, headers: { Accept: 'application/json' } },
    );
    cfg = res.data.data;
  } catch (e) {
    const err = toAppError(e);
    if (err.kind === 'network' || err.kind === 'timeout') {
      throw new ServerCheckFailure('unreachable');
    }
    // 404 / AttributeError / not whitelisted → app not installed
    throw new ServerCheckFailure('app_missing');
  }

  if (!cfg || typeof cfg.api_version !== 'number' || !cfg.oauth) {
    throw new ServerCheckFailure('app_missing');
  }
  if (cfg.frappe_major_version !== SUPPORTED_FRAPPE_MAJOR || !cfg.erpnext_installed) {
    throw new ServerCheckFailure('unsupported_version', String(cfg.frappe_major_version));
  }
  if (!cfg.enabled || !cfg.oauth.client_id) throw new ServerCheckFailure('disabled');
  if (cfg.api_version > env.supportedApiVersion) {
    // Server speaks a newer contract than this build understands → ask user to update the app.
    throw new ServerCheckFailure('api_too_new', String(cfg.api_version));
  }
  return cfg;
}

/** Semver-ish compare: returns true when `current` >= `minimum`. */
export function isVersionAtLeast(current: string, minimum: string | null): boolean {
  if (!minimum) return true;
  const a = current.split('.').map((n) => parseInt(n, 10) || 0);
  const b = minimum.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}
