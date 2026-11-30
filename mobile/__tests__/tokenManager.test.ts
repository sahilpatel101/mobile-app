import * as SecureStore from 'expo-secure-store';

import { AppError } from '@/api/errors';
import * as oauth from '@/api/oauth';
import { parseTokenResponse, type TokenSet } from '@/api/oauth';
import { REFRESH_MARGIN_MS, TokenManager } from '@/api/tokenManager';
import { loadTokens } from '@/api/tokenStore';

const ORIGIN = 'https://erp.example.com';

function tokens(over: Partial<TokenSet> = {}): TokenSet {
  return { accessToken: 'a1', refreshToken: 'r1', expiresAt: Date.now() + 3600_000, ...over };
}

beforeEach(() => {
  jest.restoreAllMocks();
  (SecureStore as unknown as { __reset: () => void }).__reset();
});

describe('parseTokenResponse', () => {
  it('computes expiresAt from expires_in', () => {
    const t = parseTokenResponse({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }, 1000);
    expect(t).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: 1000 + 3600_000,
      scope: undefined,
    });
  });
  it('defaults lifetime and rejects missing access_token', () => {
    expect(parseTokenResponse({ access_token: 'a' }, 0).expiresAt).toBe(3600_000);
    expect(() => parseTokenResponse({})).toThrow(AppError);
  });
});

describe('TokenManager', () => {
  it('returns the current token when fresh', async () => {
    const spy = jest.spyOn(oauth, 'refreshTokens');
    const m = new TokenManager(ORIGIN, 'cid', tokens());
    await expect(m.getAccessToken()).resolves.toBe('a1');
    expect(spy).not.toHaveBeenCalled();
  });

  it('refreshes proactively inside the margin and persists to SecureStore', async () => {
    jest
      .spyOn(oauth, 'refreshTokens')
      .mockResolvedValue(tokens({ accessToken: 'a2', refreshToken: 'r2' }));
    const m = new TokenManager(
      ORIGIN,
      'cid',
      tokens({ expiresAt: Date.now() + REFRESH_MARGIN_MS - 1 }),
    );
    await expect(m.getAccessToken()).resolves.toBe('a2');
    expect((await loadTokens(ORIGIN))?.refreshToken).toBe('r2');
  });

  it('single-flights concurrent refreshes', async () => {
    let resolve!: (t: TokenSet) => void;
    const spy = jest
      .spyOn(oauth, 'refreshTokens')
      .mockImplementation(() => new Promise<TokenSet>((r) => (resolve = r)));
    const m = new TokenManager(ORIGIN, 'cid', tokens({ expiresAt: 0 }));
    const calls = Promise.all([m.getAccessToken(), m.getAccessToken(), m.refresh('a1')]);
    resolve(tokens({ accessToken: 'a2' }));
    const results = await calls;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(results[0]).toBe('a2');
    expect(results[1]).toBe('a2');
  });

  it('does not refresh again if another call already replaced the failed token', async () => {
    const spy = jest.spyOn(oauth, 'refreshTokens');
    const m = new TokenManager(ORIGIN, 'cid', tokens({ accessToken: 'new' }));
    await expect(m.refresh('old')).resolves.toMatchObject({ accessToken: 'new' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('expires the session (wipes tokens, notifies) when the refresh token is rejected', async () => {
    jest.spyOn(oauth, 'refreshTokens').mockRejectedValue(new AppError('auth', '', { status: 400 }));
    const m = new TokenManager(ORIGIN, 'cid', tokens({ expiresAt: 0 }));
    await m.setTokens(tokens({ expiresAt: 0 }));
    const onExpired = jest.fn();
    m.onExpired(onExpired);
    await expect(m.getAccessToken()).rejects.toMatchObject({ kind: 'auth' });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(m.current).toBeNull();
    expect(await loadTokens(ORIGIN)).toBeNull();
  });

  it('keeps tokens on a network failure during refresh (user can retry when online)', async () => {
    jest.spyOn(oauth, 'refreshTokens').mockRejectedValue(new AppError('network', ''));
    const m = new TokenManager(ORIGIN, 'cid', tokens({ expiresAt: 0 }));
    const onExpired = jest.fn();
    m.onExpired(onExpired);
    await expect(m.getAccessToken()).rejects.toMatchObject({ kind: 'network' });
    expect(onExpired).not.toHaveBeenCalled();
    expect(m.current).not.toBeNull();
  });

  it('signOut revokes access + refresh tokens and clears storage', async () => {
    const revoke = jest.spyOn(oauth, 'revokeToken').mockResolvedValue(true);
    const m = new TokenManager(ORIGIN, 'cid', null);
    await m.setTokens(tokens());
    await m.signOut();
    expect(revoke).toHaveBeenCalledWith(ORIGIN, 'a1');
    expect(revoke).toHaveBeenCalledWith(ORIGIN, 'r1');
    expect(m.current).toBeNull();
    expect(await loadTokens(ORIGIN)).toBeNull();
  });
});
