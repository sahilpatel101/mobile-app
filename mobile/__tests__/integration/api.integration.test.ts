/**
 * End-to-end API integration tests against a live ERPNext v16 site with erp_mobile_api + seed data.
 * Runs the app's real API layer (src/api/*). Only the system-browser login step is simulated
 * with a cookie session, exactly as the browser would do it.
 *
 *   ERP_URL=http://127.0.0.1:8002 ERP_PASSWORD=... npm run test:integration
 *
 * Credentials come only from environment variables (never committed).
 */
import { connect, disconnect } from '@/api/client';
import { AppError } from '@/api/errors';
import {
  callMethod,
  cancelDoc,
  getDoc,
  getList,
  insertIdempotent,
  searchLink,
  submitDoc,
} from '@/api/frappe';
import { exchangeCode, refreshTokens, revokeToken } from '@/api/oauth';
import { checkServer, type MobileConfig } from '@/api/server';
import { TokenManager } from '@/api/tokenManager';
import type { DashboardSummary, SessionContext } from '@/api/types';
import type { SalesOrder } from '@/modules/salesOrder';

const ORIGIN = (process.env.ERP_URL ?? '').replace(/\/+$/, '');
const PASSWORD = process.env.ERP_PASSWORD ?? '';
const REDIRECT = 'sanskarerp-dev://oauth/callback';
const SALES = 'mobile.sales@example.com';
const STOCK = 'mobile.stock@example.com';
const NOROLE = 'mobile.norole@example.com';

const run = ORIGIN && PASSWORD ? describe : describe.skip;
jest.setTimeout(60_000);

// Web Crypto + btoa are globals in Node 24 (avoids pulling Node typings into the RN app).
const webCrypto = (
  globalThis as unknown as {
    crypto: {
      getRandomValues(a: Uint8Array): Uint8Array;
      subtle: { digest(alg: string, data: Uint8Array): Promise<ArrayBuffer> };
    };
  }
).crypto;

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function pkce() {
  const verifier = b64url(webCrypto.getRandomValues(new Uint8Array(48)));
  const digest = await webCrypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

/** Simulates the system browser: password login on /login, returns the session cookie. */
async function browserLogin(user: string): Promise<string> {
  const res = await fetch(`${ORIGIN}/api/method/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ usr: user, pwd: PASSWORD }),
  });
  expect(res.status).toBe(200);
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  const sid = cookies.find((c) => c?.startsWith('sid='));
  expect(sid).toBeTruthy();
  return cookies.join('; ');
}

async function authorize(cookie: string, params: Record<string, string>) {
  const url = `${ORIGIN}/api/method/frappe.integrations.oauth2.authorize?${new URLSearchParams(params)}`;
  return fetch(url, { headers: { Cookie: cookie }, redirect: 'manual' });
}

async function getCode(cfg: MobileConfig, user: string, challenge: string, state = 'st-1') {
  const cookie = await browserLogin(user);
  const res = await authorize(cookie, {
    client_id: cfg.oauth.client_id!,
    response_type: 'code',
    redirect_uri: REDIRECT,
    scope: cfg.oauth.scopes.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get('location') ?? '');
  expect(`${location.protocol}//${location.host}${location.pathname}`).toBe(REDIRECT);
  expect(location.searchParams.get('state')).toBe(state);
  const code = location.searchParams.get('code');
  expect(code).toBeTruthy();
  return code!;
}

async function signIn(cfg: MobileConfig, user: string): Promise<TokenManager> {
  const { verifier, challenge } = await pkce();
  const code = await getCode(cfg, user, challenge);
  const tokens = await exchangeCode(ORIGIN, {
    code,
    codeVerifier: verifier,
    redirectUri: REDIRECT,
    clientId: cfg.oauth.client_id!,
  });
  const tm = new TokenManager(ORIGIN, cfg.oauth.client_id!, null);
  await tm.setTokens(tokens);
  connect(tm);
  return tm;
}

run('ERPNext v16 integration', () => {
  let cfg: MobileConfig;

  beforeAll(async () => {
    cfg = await checkServer(ORIGIN);
  });
  afterEach(() => disconnect());

  describe('server discovery', () => {
    it('validates the server and returns the public OAuth client', () => {
      expect(cfg.frappe_major_version).toBe(16);
      expect(cfg.enabled).toBe(true);
      expect(cfg.oauth.client_id).toBeTruthy();
      expect(cfg.oauth.redirect_uris).toContain(REDIRECT);
    });
  });

  describe('OAuth 2.0 + PKCE', () => {
    it('rejects authorize without PKCE for the mobile client (enforce_pkce hook)', async () => {
      const cookie = await browserLogin(SALES);
      const res = await authorize(cookie, {
        client_id: cfg.oauth.client_id!,
        response_type: 'code',
        redirect_uri: REDIRECT,
        scope: 'all openid',
        state: 's',
      });
      expect(res.status).toBe(403);
    });

    it('rejects an unregistered redirect URI', async () => {
      const cookie = await browserLogin(SALES);
      const { challenge } = await pkce();
      const res = await authorize(cookie, {
        client_id: cfg.oauth.client_id!,
        response_type: 'code',
        redirect_uri: 'evilapp://oauth/callback',
        scope: 'all openid',
        state: 's',
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      expect(res.status).not.toBe(302);
    });

    it('rejects code exchange with a wrong verifier, and a reused code', async () => {
      const { verifier, challenge } = await pkce();
      const code = await getCode(cfg, SALES, challenge);
      await expect(
        exchangeCode(ORIGIN, {
          code,
          codeVerifier: (await pkce()).verifier,
          redirectUri: REDIRECT,
          clientId: cfg.oauth.client_id!,
        }),
      ).rejects.toBeInstanceOf(AppError);
      // The right verifier still works once…
      const ok = await exchangeCode(ORIGIN, {
        code,
        codeVerifier: verifier,
        redirectUri: REDIRECT,
        clientId: cfg.oauth.client_id!,
      }).catch((e: unknown) => e);
      // (oauthlib may invalidate the code after the failed attempt; either outcome is safe)
      if (!(ok instanceof AppError)) {
        // …but never twice.
        await expect(
          exchangeCode(ORIGIN, {
            code,
            codeVerifier: verifier,
            redirectUri: REDIRECT,
            clientId: cfg.oauth.client_id!,
          }),
        ).rejects.toBeInstanceOf(AppError);
      }
    });

    it('signs in, refreshes, and revokes', async () => {
      const tm = await signIn(cfg, SALES);
      const first = tm.current!;
      expect(first.refreshToken).toBeTruthy();
      expect(first.expiresAt).toBeGreaterThan(Date.now());

      const ctx = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
      expect(ctx.user).toBe(SALES);

      const refreshed = await refreshTokens(ORIGIN, {
        refreshToken: first.refreshToken!,
        clientId: cfg.oauth.client_id!,
      });
      expect(refreshed.accessToken).not.toBe(first.accessToken);
      await tm.setTokens(refreshed);
      const ctx2 = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
      expect(ctx2.user).toBe(SALES);

      // Record whether the old refresh token still works (rotation behaviour of Frappe v16).
      const reuse = await refreshTokens(ORIGIN, {
        refreshToken: first.refreshToken!,
        clientId: cfg.oauth.client_id!,
      }).then(
        () => 'old refresh token still valid',
        () => 'old refresh token rejected',
      );
      console.log(`[integration] refresh rotation: ${reuse}`);

      const accessToRevoke = tm.current!.accessToken;
      await tm.signOut();
      // Best-effort: never throws. Frappe v16 answers 403 for unknown tokens, so this resolves false.
      await expect(revokeToken(ORIGIN, 'not-a-token')).resolves.toBe(false);
      const res = await fetch(
        `${ORIGIN}/api/v2/method/erp_mobile_api.api.session.get_session_context`,
        {
          headers: { Authorization: `Bearer ${accessToRevoke}`, Accept: 'application/json' },
        },
      );
      expect(res.status).toBe(401);
    });

    it('expired/invalid access token triggers transparent refresh via the HTTP client', async () => {
      const tm = await signIn(cfg, SALES);
      // Corrupt the access token but keep the refresh token → client must refresh on 401 and retry.
      await tm.setTokens({
        ...tm.current!,
        accessToken: 'invalid-token',
        expiresAt: Date.now() + 3600_000,
      });
      const ctx = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
      expect(ctx.user).toBe(SALES);
      expect(tm.current!.accessToken).not.toBe('invalid-token');
      await tm.signOut();
    });
  });

  describe('authorisation', () => {
    it('user without ERPNext roles is refused at OAuth authorize', async () => {
      // Frappe v16 OAuth clients allow only "System User" by default; a user with no desk roles
      // becomes a Website User and never receives an authorization code.
      const { challenge } = await pkce();
      const cookie = await browserLogin(NOROLE);
      const res = await authorize(cookie, {
        client_id: cfg.oauth.client_id!,
        redirect_uri: REDIRECT,
        response_type: 'code',
        scope: 'all openid',
        state: 'st-norole',
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      expect(res.status).toBe(400);
      expect(res.headers.get('location')).toBeNull();
    });

    it('stock user gets read-only Sales Orders (standard ERPNext permissions)', async () => {
      const tm = await signIn(cfg, STOCK);
      const ctx = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
      expect(ctx.permissions['Sales Order']!.read).toBe(true);
      expect(ctx.permissions['Sales Order']!.create).toBe(false);
      await tm.signOut();
    });

    it('sales user only sees their permitted company', async () => {
      const tm = await signIn(cfg, SALES);
      const ctx = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
      expect(ctx.companies).toHaveLength(1);
      const companies = await getList<{ name: string }>('Company', { fields: ['name'], limit: 10 });
      expect(companies.data.map((c) => c.name)).toEqual([ctx.companies[0]!.name]);
      await tm.signOut();
    });
  });

  describe('functional flows (Sales User)', () => {
    let tm: TokenManager;
    let ctx: SessionContext;
    beforeAll(async () => {
      tm = await signIn(cfg, SALES);
      ctx = await callMethod<SessionContext>(
        'erp_mobile_api.api.session.get_session_context',
        {},
        { httpMethod: 'GET' },
      );
    });
    afterAll(async () => {
      await tm.signOut();
    });
    beforeEach(() => connect(tm));

    it('dashboard summary returns permitted tiles', async () => {
      const s = await callMethod<DashboardSummary>(
        'erp_mobile_api.api.dashboard.get_summary',
        { company: ctx.default_company },
        { httpMethod: 'GET' },
      );
      expect(s.tiles.map((t) => t.key)).toEqual(
        expect.arrayContaining(['so_month', 'customers_new']),
      );
    });

    it('lists, paginates and searches customers', async () => {
      const page1 = await getList<{ name: string }>('Customer', {
        fields: ['name', 'customer_name'],
        limit: 2,
      });
      expect(page1.data.length).toBeLessThanOrEqual(2);
      const search = await getList<{ customer_name: string }>('Customer', {
        fields: ['name', 'customer_name'],
        orFilters: [
          ['customer_name', 'like', '%Mobile Test%'],
          ['name', 'like', '%Mobile Test%'],
        ],
        limit: 20,
      });
      expect(search.data.length).toBeGreaterThanOrEqual(1);
      const links = await searchLink('Customer Group', '', { filters: { is_group: 0 } });
      expect(links.length).toBeGreaterThan(0);
    });

    it('creates a customer idempotently (same request id → same document)', async () => {
      const rid = `it-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const doc = {
        customer_name: `IT Customer ${rid}`,
        customer_type: 'Company',
        customer_group: ctx.defaults.customer_group,
        territory: ctx.defaults.territory,
        mobile_no: '9876543210',
        email_id: `${rid}@example.com`,
        mobile_request_id: rid,
      };
      const a = await insertIdempotent<{
        name: string;
        mobile_no?: string;
        customer_primary_contact?: string;
      }>('Customer', doc);
      const b = await insertIdempotent<{ name: string }>('Customer', doc); // simulated retry
      expect(b.name).toBe(a.name);
      const count = await getList('Customer', {
        fields: ['name'],
        filters: [['mobile_request_id', '=', rid]],
        limit: 5,
      });
      expect(count.data).toHaveLength(1);
      const saved = await getDoc<{
        name: string;
        mobile_no?: string;
        customer_primary_contact?: string;
      }>('Customer', a.name);
      console.log(
        `[integration] customer primary contact created: ${!!saved.customer_primary_contact}, mobile_no=${saved.mobile_no ? 'set' : 'empty'}`,
      );
    });

    it('creates, prices, submits and cancels a Sales Order with ERPNext-calculated totals', async () => {
      const customers = await getList<{ name: string }>('Customer', {
        fields: ['name'],
        filters: [['customer_name', 'like', 'Mobile Test%']],
        limit: 1,
      });
      const customer = customers.data[0]!.name;
      const today = new Date().toISOString().slice(0, 10);

      const preview = await callMethod<{ price_list_rate?: number; rate?: number }>(
        'erpnext.stock.get_item_details.get_item_details',
        {
          ctx: {
            item_code: 'MOB-TEA-250',
            company: ctx.default_company,
            customer,
            doctype: 'Sales Order',
            selling_price_list: ctx.defaults.selling_price_list,
            currency: 'INR',
            price_list_currency: 'INR',
            conversion_rate: 1,
            plc_conversion_rate: 1,
            qty: 2,
            transaction_date: today,
          },
        },
      );
      expect(preview.price_list_rate).toBe(180);

      const rid = `it-so-${Date.now()}`;
      const so = await insertIdempotent<SalesOrder>('Sales Order', {
        company: ctx.default_company,
        customer,
        transaction_date: today,
        delivery_date: today,
        items: [
          { item_code: 'MOB-TEA-250', qty: 2, delivery_date: today },
          { item_code: 'MOB-COF-500', qty: 1, delivery_date: today },
        ],
        mobile_request_id: rid,
      });
      expect(so.docstatus).toBe(0);
      console.log(
        `[integration] SO ${so.name}: rates=${so.items.map((i) => i.rate).join(',')} net=${so.net_total} taxes=${so.total_taxes_and_charges} grand=${so.grand_total} taxes_rows=${so.taxes?.length ?? 0}`,
      );
      expect(so.items[0]!.rate).toBe(180);
      expect(so.net_total).toBe(2 * 180 + 420);

      const retry = await insertIdempotent<SalesOrder>('Sales Order', {
        company: ctx.default_company,
        customer,
        transaction_date: today,
        delivery_date: today,
        items: [{ item_code: 'MOB-TEA-250', qty: 2, delivery_date: today }],
        mobile_request_id: rid,
      });
      expect(retry.name).toBe(so.name);

      const submitted = await submitDoc<SalesOrder>(
        await getDoc<SalesOrder>('Sales Order', so.name),
      );
      expect(submitted.docstatus).toBe(1);

      // Standard ERPNext v16 grants Sales User cancel on Sales Order.
      const cancelled = await cancelDoc<SalesOrder>('Sales Order', so.name);
      expect(cancelled.docstatus).toBe(2);
    });

    it('surfaces ERPNext validation messages unchanged', async () => {
      const err = await insertIdempotent('Sales Order', {
        company: ctx.default_company,
        customer: 'Does Not Exist Customer',
        transaction_date: '2026-01-01',
        delivery_date: '2026-01-01',
        items: [{ item_code: 'MOB-TEA-250', qty: 1 }],
        mobile_request_id: `it-bad-${Date.now()}`,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).kind).toBe('validation');
      expect((err as AppError).messages.join(' ')).toMatch(/Customer/i);
    });
  });
});
