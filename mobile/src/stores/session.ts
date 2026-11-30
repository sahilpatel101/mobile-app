import * as AuthSession from 'expo-auth-session';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { connect, disconnect, getConnection, hasConnection } from '@/api/client';
import { toAppError } from '@/api/errors';
import { callMethod } from '@/api/frappe';
import { exchangeCode } from '@/api/oauth';
import type { MobileConfig } from '@/api/server';
import { TokenManager } from '@/api/tokenManager';
import { loadTokens } from '@/api/tokenStore';
import type { SessionContext } from '@/api/types';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { queryClient } from '@/providers/queryClient';
import { getActiveServer, useServers } from './servers';
import { persistStorage } from './storage';

export type SessionStatus = 'booting' | 'signedOut' | 'signedIn';
export type SignOutReason = 'user' | 'expired' | 'server_changed';

interface SessionState {
  status: SessionStatus;
  context: SessionContext | null;
  company: string | null;
  lastSignOutReason: SignOutReason | null;
  /** Persisted per server so the app can start offline with the last known context. */
  cache: Record<string, { context: SessionContext; company: string | null }>;

  bootstrap: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: (reason?: SignOutReason) => Promise<void>;
  refreshContext: () => Promise<SessionContext | null>;
  setCompany: (company: string) => void;
}

export const OAUTH_CALLBACK_PATH = 'oauth/callback';
const START_LOGIN_PATH = '/api/method/erp_mobile_api.api.auth.start_login';

export function getRedirectUri(): string {
  return AuthSession.makeRedirectUri({ scheme: env.scheme, path: OAUTH_CALLBACK_PATH });
}

export class SignInError extends Error {
  constructor(
    readonly reason:
      'no_server' | 'redirect_not_registered' | 'cancelled' | 'state_mismatch' | 'failed',
    readonly detail?: unknown,
  ) {
    super(reason);
    this.name = 'SignInError';
  }
}

function pickCompany(ctx: SessionContext, preferred: string | null): string | null {
  const names = ctx.companies.map((c) => c.name);
  if (preferred && names.includes(preferred)) return preferred;
  return ctx.default_company ?? names[0] ?? null;
}

let unsubscribeExpired: (() => void) | null = null;

function attach(tokens: TokenManager) {
  unsubscribeExpired?.();
  connect(tokens);
  unsubscribeExpired = tokens.onExpired(() => {
    logger.info('session expired');
    void useSession.getState().signOut('expired');
  });
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      status: 'booting',
      context: null,
      company: null,
      lastSignOutReason: null,
      cache: {},

      bootstrap: async () => {
        const server = getActiveServer();
        if (!server?.config.oauth.client_id) {
          set({ status: 'signedOut' });
          return;
        }
        const tokens = await loadTokens(server.origin);
        if (!tokens) {
          set({ status: 'signedOut' });
          return;
        }
        attach(new TokenManager(server.origin, server.config.oauth.client_id, tokens));
        const cached = get().cache[server.origin];
        if (cached) {
          // Start immediately with cached context; revalidate in the background.
          set({ status: 'signedIn', context: cached.context, company: cached.company });
          void get().refreshContext();
          return;
        }
        try {
          const ctx = await get().refreshContext();
          set({ status: ctx ? 'signedIn' : 'signedOut' });
        } catch {
          set({ status: 'signedOut' });
        }
      },

      signIn: async () => {
        const server = getActiveServer();
        const clientId = server?.config.oauth.client_id;
        if (!server || !clientId) throw new SignInError('no_server');

        const redirectUri = getRedirectUri();
        if (!server.config.oauth.redirect_uris.includes(redirectUri)) {
          logger.warn('redirect URI not registered on server', { redirectUri });
          throw new SignInError('redirect_not_registered');
        }

        const request = new AuthSession.AuthRequest({
          clientId,
          redirectUri,
          scopes: server.config.oauth.scopes,
          responseType: AuthSession.ResponseType.Code,
          usePKCE: true,
          codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
        });
        // Goes through start_login so a stale browser session is never silently reused.
        const result = await request.promptAsync(
          { authorizationEndpoint: `${server.origin}${START_LOGIN_PATH}` },
          { preferEphemeralSession: true },
        );

        if (result.type === 'cancel' || result.type === 'dismiss' || result.type === 'locked') {
          throw new SignInError('cancelled');
        }
        if (result.type !== 'success') {
          throw new SignInError('failed', result.type === 'error' ? result.error : undefined);
        }
        if (result.params.state !== request.state) throw new SignInError('state_mismatch');
        const code = result.params.code;
        if (!code || !request.codeVerifier) throw new SignInError('failed');

        const tokenSet = await exchangeCode(server.origin, {
          code,
          codeVerifier: request.codeVerifier,
          redirectUri,
          clientId,
        });
        const manager = new TokenManager(server.origin, clientId, null);
        await manager.setTokens(tokenSet);
        attach(manager);

        const ctx = await get().refreshContext();
        if (!ctx) throw new SignInError('failed');
        queryClient.clear();
        set({ status: 'signedIn', lastSignOutReason: null });
      },

      refreshContext: async () => {
        if (!hasConnection()) return null;
        const origin = getConnection().origin;
        try {
          const ctx = await callMethod<SessionContext>(
            'erp_mobile_api.api.session.get_session_context',
            {},
            { httpMethod: 'GET' },
          );
          const company = pickCompany(ctx, get().company);
          set((s) => ({
            context: ctx,
            company,
            cache: { ...s.cache, [origin]: { context: ctx, company } },
          }));
          return ctx;
        } catch (e) {
          const err = toAppError(e);
          if (err.kind === 'auth') {
            // Token manager already fired the expired listener when refresh failed.
            return null;
          }
          logger.warn('refreshContext failed', { kind: err.kind });
          if (!get().context) throw err;
          return get().context;
        }
      },

      setCompany: (company) => {
        const ctx = get().context;
        if (!ctx || !ctx.companies.some((c) => c.name === company)) return;
        const origin = hasConnection() ? getConnection().origin : null;
        set((s) => ({
          company,
          cache:
            origin && s.cache[origin]
              ? { ...s.cache, [origin]: { context: ctx, company } }
              : s.cache,
        }));
      },

      signOut: async (reason = 'user') => {
        if (get().status === 'signedOut' && reason !== 'user') return;
        const origin = hasConnection() ? getConnection().origin : null;
        try {
          if (hasConnection()) {
            const { tokens } = getConnection();
            if (reason === 'user') await tokens.signOut();
            else await tokens.signOut().catch(() => undefined);
          }
        } finally {
          unsubscribeExpired?.();
          unsubscribeExpired = null;
          disconnect();
          queryClient.clear();
          set((s) => {
            const cache = { ...s.cache };
            if (origin) delete cache[origin];
            return {
              status: 'signedOut',
              context: null,
              company: null,
              lastSignOutReason: reason,
              cache,
            };
          });
        }
      },
    }),
    {
      name: 'session.v1',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ cache: s.cache, company: s.company }),
    },
  ),
);

/** Switch active server. Signs out of (and revokes tokens for) the current server first. */
export async function switchServer(origin: string, config: MobileConfig) {
  const { status, signOut } = useSession.getState();
  if (status === 'signedIn') await signOut('server_changed');
  useServers.getState().upsert(origin, config);
  useServers.getState().setActive(origin);
}

export function useCan(doctype: string, ptype: keyof SessionContext['permissions'][string]) {
  return useSession((s) => s.context?.permissions[doctype]?.[ptype] === true);
}
