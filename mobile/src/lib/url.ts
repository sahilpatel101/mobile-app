export type ServerUrlError = 'empty' | 'invalid' | 'insecure' | 'credentials' | 'path';

export type ServerUrlResult = { ok: true; url: string } | { ok: false; error: ServerUrlError };

/**
 * Normalises user input into an origin such as `https://erp.example.com`.
 * - adds https:// when no scheme is given
 * - rejects http:// unless allowInsecureHttp (development builds only)
 * - rejects embedded credentials and non-root paths (Frappe sites are served at the root)
 */
export function normalizeServerUrl(input: string, allowInsecureHttp: boolean): ServerUrlResult {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { ok: false, error: 'empty' };

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: 'invalid' };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'https:' && protocol !== 'http:') return { ok: false, error: 'invalid' };
  if (protocol === 'http:' && !allowInsecureHttp) return { ok: false, error: 'insecure' };
  if (parsed.username || parsed.password) return { ok: false, error: 'credentials' };
  if (!parsed.hostname || /\s/.test(parsed.hostname)) return { ok: false, error: 'invalid' };

  const path = parsed.pathname.replace(/\/+$/, '');
  if (path && path !== '/app' && path !== '/desk') return { ok: false, error: 'path' };

  const port = parsed.port ? `:${parsed.port}` : '';
  return { ok: true, url: `${protocol}//${parsed.hostname.toLowerCase()}${port}` };
}

/** Stable, SecureStore-safe key for a server origin (alphanumerics, ".", "-", "_"). */
export function serverKey(origin: string): string {
  return origin.replace(/^https?:\/\//, '').replace(/[^A-Za-z0-9._-]/g, '_');
}
