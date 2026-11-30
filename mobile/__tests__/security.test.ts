import { redact } from '@/lib/logger';
import { normalizeServerUrl, serverKey } from '@/lib/url';

describe('normalizeServerUrl', () => {
  it('adds https and strips paths/trailing slashes', () => {
    expect(normalizeServerUrl('erp.example.com', false)).toEqual({
      ok: true,
      url: 'https://erp.example.com',
    });
    expect(normalizeServerUrl(' HTTPS://ERP.Example.com/ ', false)).toEqual({
      ok: true,
      url: 'https://erp.example.com',
    });
    expect(normalizeServerUrl('https://erp.example.com/app', false)).toEqual({
      ok: true,
      url: 'https://erp.example.com',
    });
    expect(normalizeServerUrl('erp.example.com:8443', false)).toEqual({
      ok: true,
      url: 'https://erp.example.com:8443',
    });
  });

  it('rejects plain http unless explicitly allowed (development builds only)', () => {
    expect(normalizeServerUrl('http://erp.example.com', false)).toEqual({
      ok: false,
      error: 'insecure',
    });
    expect(normalizeServerUrl('http://192.168.1.10:8002', true)).toEqual({
      ok: true,
      url: 'http://192.168.1.10:8002',
    });
  });

  it('rejects credentials, other schemes, deep paths and junk', () => {
    expect(normalizeServerUrl('https://admin:pw@erp.example.com', false)).toEqual({
      ok: false,
      error: 'credentials',
    });
    expect(normalizeServerUrl('ftp://erp.example.com', false)).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(normalizeServerUrl('javascript:alert(1)', false).ok).toBe(false);
    expect(normalizeServerUrl('https://erp.example.com/api/method/x', false)).toEqual({
      ok: false,
      error: 'path',
    });
    expect(normalizeServerUrl('', false)).toEqual({ ok: false, error: 'empty' });
  });

  it('produces SecureStore-safe keys', () => {
    expect(serverKey('https://erp.example.com:8443')).toMatch(/^[A-Za-z0-9._-]+$/);
  });
});

describe('logger redaction', () => {
  it('redacts secrets by key at any depth', () => {
    const out = redact({
      headers: { Authorization: 'Bearer abc.def' },
      body: { access_token: 'x', refresh_token: 'y', code_verifier: 'z', password: 'p', ok: 1 },
    }) as Record<string, Record<string, unknown>>;
    expect(out.headers?.Authorization).toBe('[REDACTED]');
    expect(out.body).toEqual({
      access_token: '[REDACTED]',
      refresh_token: '[REDACTED]',
      code_verifier: '[REDACTED]',
      password: '[REDACTED]',
      ok: 1,
    });
  });

  it('redacts bearer tokens, token query params and emails inside strings', () => {
    const s = redact(
      'GET /x?code=abc123&state=s Authorization: Bearer tok_123 user a.b@c.com',
    ) as string;
    expect(s).not.toContain('abc123');
    expect(s).not.toContain('tok_123');
    expect(s).not.toContain('a.b@c.com');
    expect(s).toContain('state=s');
  });
});

describe('server HTML never shown raw', () => {
  const { plainText, hasMarkup } = jest.requireActual('@/lib/text') as typeof import('@/lib/text');
  const { toLinkOption } = jest.requireActual('@/api/frappe') as typeof import('@/api/frappe');

  it('turns a Frappe customer search result into a clean name + details', () => {
    const o = toLinkOption({
      value: 'Gujarat Home Decor',
      label: 'Gujarat Home Decor',
      description:
        'Gujarat Home Decor, Dealer, Ahmedabad West, 9879034567, Vastrapur Lake Road, Vastrapur<br>\nAhmedabad<br>\nGujarat<br>380015<br>India<br>\n<br>\n',
    });
    expect(o.title).toBe('Gujarat Home Decor');
    expect(o.description).toBe(
      'Dealer, Ahmedabad West, 9879034567, Vastrapur Lake Road, Vastrapur, Ahmedabad, Gujarat, 380015, India',
    );
    expect(o.description).not.toMatch(/<|>/);
  });
  it('uses the item name (not the code) for items', () => {
    const o = toLinkOption({
      value: 'AP-AQP-20L',
      label: 'AP-AQP-20L',
      description: 'Aqua Primer 20 L, Primers',
    });
    expect(o).toMatchObject({ title: 'Aqua Primer 20 L', description: 'Primers' });
  });
  it('falls back to label / value without a description', () => {
    expect(toLinkOption({ value: 'X-1' }).title).toBe('X-1');
    expect(toLinkOption({ value: 'X-1', label: 'Ex <b>One</b>' }).title).toBe('Ex One');
  });
  it('detects only real markup', () => {
    expect(hasMarkup('a<br>b')).toBe(true);
    expect(hasMarkup('Patel &amp; Sons')).toBe(true);
    expect(hasMarkup('qty < 5 and > 2')).toBe(false);
    expect(plainText('Line 1<br>Line 2<br><br>')).toBe('Line 1\nLine 2');
    expect(plainText('A<br>A, B', { singleLine: true })).toBe('A, B');
  });
});
