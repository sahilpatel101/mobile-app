import axios from 'axios';

import { env } from '@/lib/env';
import { AppError, toAppError } from './errors';

/** Frappe v16 OAuth2 endpoints (frappe/integrations/oauth2.py). */
export function oauthEndpoints(origin: string) {
  const base = `${origin}/api/method/frappe.integrations.oauth2`;
  return {
    authorizationEndpoint: `${base}.authorize`,
    tokenEndpoint: `${base}.get_token`,
    revocationEndpoint: `${base}.revoke_token`,
    userInfoEndpoint: `${base}.openid_profile`,
  };
}

export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  /** epoch ms */
  expiresAt: number;
  scope?: string;
}

interface RawTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number | string;
  scope?: string;
  token_type?: string;
}

/** Frappe/oauthlib default lifetime when expires_in is missing. */
const DEFAULT_EXPIRES_IN_S = 3600;

export function parseTokenResponse(raw: RawTokenResponse, now = Date.now()): TokenSet {
  if (!raw.access_token) {
    throw new AppError('auth', '', { excType: 'OAuth:invalid_response' });
  }
  const expiresIn = Number(raw.expires_in ?? DEFAULT_EXPIRES_IN_S) || DEFAULT_EXPIRES_IN_S;
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token ?? null,
    expiresAt: now + expiresIn * 1000,
    scope: raw.scope,
  };
}

const form = (data: Record<string, string>) => new URLSearchParams(data).toString();
const formHeaders = {
  'Content-Type': 'application/x-www-form-urlencoded',
  Accept: 'application/json',
};

/** Authorization Code + PKCE exchange. Public client: no secret is sent (by design). */
export async function exchangeCode(
  origin: string,
  params: { code: string; codeVerifier: string; redirectUri: string; clientId: string },
): Promise<TokenSet> {
  try {
    const res = await axios.post<RawTokenResponse>(
      oauthEndpoints(origin).tokenEndpoint,
      form({
        grant_type: 'authorization_code',
        code: params.code,
        redirect_uri: params.redirectUri,
        client_id: params.clientId,
        code_verifier: params.codeVerifier,
      }),
      { headers: formHeaders, timeout: env.requestTimeoutMs },
    );
    return parseTokenResponse(res.data);
  } catch (e) {
    throw toAppError(e);
  }
}

export async function refreshTokens(
  origin: string,
  params: { refreshToken: string; clientId: string },
): Promise<TokenSet> {
  try {
    const res = await axios.post<RawTokenResponse>(
      oauthEndpoints(origin).tokenEndpoint,
      form({
        grant_type: 'refresh_token',
        refresh_token: params.refreshToken,
        client_id: params.clientId,
      }),
      { headers: formHeaders, timeout: env.requestTimeoutMs },
    );
    const set = parseTokenResponse(res.data);
    // Some servers don't rotate refresh tokens; keep the old one in that case.
    return { ...set, refreshToken: set.refreshToken ?? params.refreshToken };
  } catch (e) {
    const err = toAppError(e);
    // Any 4xx from the token endpoint means the refresh token is no longer usable.
    if (err.status && err.status >= 400 && err.status < 500) {
      throw new AppError('auth', err.message, {
        status: err.status,
        excType: err.excType,
        cause: e,
      });
    }
    throw err;
  }
}

/** Best-effort revocation; never throws. */
export async function revokeToken(origin: string, token: string): Promise<boolean> {
  try {
    await axios.post(oauthEndpoints(origin).revocationEndpoint, form({ token }), {
      headers: formHeaders,
      timeout: 8_000,
    });
    return true;
  } catch {
    return false;
  }
}
