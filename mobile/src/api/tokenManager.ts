import { logger } from '@/lib/logger';
import { AppError } from './errors';
import { refreshTokens, revokeToken, type TokenSet } from './oauth';
import { clearTokens, saveTokens } from './tokenStore';

/** Refresh this long before expiry to absorb clock skew and slow networks. */
export const REFRESH_MARGIN_MS = 60_000;

type ExpiredListener = () => void;

/**
 * Owns the token set for the active server.
 * - getAccessToken(): returns a fresh token, refreshing proactively
 * - refresh(): single-flight — concurrent callers share one network refresh
 * - on unrecoverable refresh failure, wipes tokens and notifies listeners (→ sign-out)
 */
export class TokenManager {
  private tokens: TokenSet | null;
  private inflight: Promise<TokenSet> | null = null;
  private listeners = new Set<ExpiredListener>();

  constructor(
    readonly origin: string,
    readonly clientId: string,
    initial: TokenSet | null,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = initial;
  }

  get current(): TokenSet | null {
    return this.tokens;
  }

  onExpired(listener: ExpiredListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async setTokens(tokens: TokenSet): Promise<void> {
    this.tokens = tokens;
    await saveTokens(this.origin, tokens);
  }

  isExpiring(tokens: TokenSet | null = this.tokens): boolean {
    return !tokens || tokens.expiresAt - this.now() <= REFRESH_MARGIN_MS;
  }

  async getAccessToken(): Promise<string> {
    if (!this.tokens) throw new AppError('auth', '');
    if (this.isExpiring()) {
      return (await this.refresh()).accessToken;
    }
    return this.tokens.accessToken;
  }

  /**
   * @param failedAccessToken the token that produced a 401. If a refresh already replaced it,
   *   the new token is returned without another network call.
   */
  refresh(failedAccessToken?: string): Promise<TokenSet> {
    if (this.inflight) return this.inflight;
    const current = this.tokens;
    if (current && failedAccessToken && current.accessToken !== failedAccessToken) {
      return Promise.resolve(current);
    }
    if (!current?.refreshToken) {
      return Promise.reject(this.expire());
    }

    this.inflight = refreshTokens(this.origin, {
      refreshToken: current.refreshToken,
      clientId: this.clientId,
    })
      .then(async (next) => {
        await this.setTokens(next);
        logger.debug('token refreshed');
        return next;
      })
      .catch((err: unknown) => {
        if (err instanceof AppError && err.kind === 'auth') {
          throw this.expire();
        }
        // Network/server error: keep tokens so the user can retry when back online.
        throw err;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  /** Mark session as dead locally and notify listeners. Returns an auth error to throw. */
  private expire(): AppError {
    this.tokens = null;
    void clearTokens(this.origin);
    for (const l of this.listeners) {
      try {
        l();
      } catch (e) {
        logger.error('expired listener failed', e);
      }
    }
    return new AppError('auth', '');
  }

  /** Revoke on server (best effort), then wipe locally. */
  async signOut(): Promise<void> {
    const t = this.tokens;
    this.tokens = null;
    if (t) {
      await Promise.all([
        revokeToken(this.origin, t.accessToken),
        t.refreshToken ? revokeToken(this.origin, t.refreshToken) : Promise.resolve(true),
      ]);
    }
    await clearTokens(this.origin);
  }
}
