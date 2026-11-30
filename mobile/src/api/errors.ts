import { isAxiosError, type AxiosError } from 'axios';

export type AppErrorKind =
  | 'network' // no connectivity / DNS / TLS failure
  | 'timeout'
  | 'auth' // 401 – session expired or revoked
  | 'permission' // 403 – PermissionError
  | 'validation' // 417 / ValidationError & friends – show server message as-is
  | 'not_found'
  | 'conflict' // duplicate entry, timestamp mismatch
  | 'rate_limited'
  | 'server' // 5xx / unknown
  | 'cancelled';

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly status?: number;
  /** Frappe exception class name, e.g. "DuplicateEntryError". */
  readonly excType?: string;
  /** All user-facing messages returned by the server (HTML stripped). */
  readonly messages: string[];

  constructor(
    kind: AppErrorKind,
    message: string,
    opts: { status?: number; excType?: string; messages?: string[]; cause?: unknown } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.kind = kind;
    this.status = opts.status;
    this.excType = opts.excType;
    this.messages = opts.messages ?? (message ? [message] : []);
    if (opts.cause !== undefined) (this as { cause?: unknown }).cause = opts.cause;
  }

  /** Retrying makes sense only for transient failures. */
  get isTransient(): boolean {
    return (
      this.kind === 'network' ||
      this.kind === 'timeout' ||
      this.kind === 'rate_limited' ||
      (this.kind === 'server' && (this.status ?? 500) >= 502)
    );
  }
}

const CONFLICT_TYPES = new Set([
  'DuplicateEntryError',
  'UniqueValidationError',
  'TimestampMismatchError',
  'DocumentLockedError',
  'QueryDeadlockError',
]);
const PERMISSION_TYPES = new Set(['PermissionError', 'CSRFTokenError']);
const AUTH_TYPES = new Set(['AuthenticationError', 'SessionExpired', 'SessionBootFailed']);
const NOT_FOUND_TYPES = new Set(['DoesNotExistError', 'PageDoesNotExistError']);

/** Strip HTML tags/entities that Frappe embeds in messages (e.g. <b>, <br>, links). */
export function stripHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

interface FrappeErrorBody {
  // v2
  errors?: { type?: string; message?: string; title?: string }[];
  messages?: { message?: string; title?: string }[];
  // v1
  exc_type?: string;
  _server_messages?: string;
  _error_message?: string;
  message?: unknown;
  exception?: string;
  // OAuth (RFC 6749)
  error?: string;
  error_description?: string;
}

function parseServerMessages(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const outer = JSON.parse(raw) as unknown[];
    return outer
      .map((m) => {
        if (typeof m !== 'string') return '';
        try {
          const inner = JSON.parse(m) as { message?: string };
          return inner.message ?? m;
        } catch {
          return m;
        }
      })
      .filter(Boolean);
  } catch {
    return [raw];
  }
}

/** Extract exception type + user-facing messages from any Frappe response body. */
export function parseFrappeErrorBody(data: unknown): { excType?: string; messages: string[] } {
  if (!data || typeof data !== 'object') {
    return { messages: typeof data === 'string' && data.length < 500 ? [data] : [] };
  }
  const body = data as FrappeErrorBody;
  const messages: string[] = [];
  let excType: string | undefined;

  if (Array.isArray(body.errors) && body.errors.length) {
    excType = body.errors[0]?.type;
    for (const e of body.errors) if (e.message) messages.push(e.message);
  }
  if (Array.isArray(body.messages)) {
    for (const m of body.messages) if (m.message) messages.push(m.message);
  }
  if (body.exc_type) excType = excType ?? body.exc_type;
  messages.push(...parseServerMessages(body._server_messages));
  if (body._error_message) messages.push(body._error_message);
  if (body.error) {
    excType = excType ?? `OAuth:${body.error}`;
    messages.push(body.error_description ?? body.error);
  }
  if (!messages.length && body.exception) {
    // "frappe.exceptions.ValidationError: Customer Name is required"
    const m = /^[\w.]+?(\w+Error|\w+Exception):\s*(.+)$/s.exec(body.exception);
    if (m) {
      excType = excType ?? m[1];
      messages.push(m[2] ?? '');
    }
  }
  if (!messages.length && typeof body.message === 'string') messages.push(body.message);

  const clean = [...new Set(messages.map(stripHtml).filter(Boolean))];
  return { excType, messages: clean };
}

function kindFor(status: number | undefined, excType: string | undefined): AppErrorKind {
  if (excType && CONFLICT_TYPES.has(excType)) return 'conflict';
  if (excType && PERMISSION_TYPES.has(excType)) return 'permission';
  if (excType && AUTH_TYPES.has(excType)) return 'auth';
  if (excType && NOT_FOUND_TYPES.has(excType)) return 'not_found';
  if (excType === 'OAuth:invalid_grant' || excType === 'OAuth:invalid_token') return 'auth';
  switch (status) {
    case 401:
      return 'auth';
    case 403:
      return 'permission';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 417:
    case 400:
    case 422:
      return 'validation';
    case 429:
      return 'rate_limited';
    default:
      if (excType && /Validation|Mandatory|Invalid|Link|NegativeStock|Frappe/i.test(excType)) {
        return 'validation';
      }
      return 'server';
  }
}

const FALLBACK: Record<AppErrorKind, string> = {
  network: 'errors.network',
  timeout: 'errors.timeout',
  auth: 'errors.auth',
  permission: 'errors.permission',
  validation: 'errors.validation',
  not_found: 'errors.notFound',
  conflict: 'errors.conflict',
  rate_limited: 'errors.rateLimited',
  server: 'errors.server',
  cancelled: 'errors.cancelled',
};

/** i18n key to use when the server gave no message. */
export function fallbackMessageKey(kind: AppErrorKind): string {
  return FALLBACK[kind];
}

/** Convert anything thrown by axios / fetch / our code into an AppError. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (isAxiosError(err)) {
    const ax = err as AxiosError;
    if (ax.code === 'ERR_CANCELED') return new AppError('cancelled', '', { cause: err });
    if (ax.code === 'ECONNABORTED' || ax.code === 'ETIMEDOUT') {
      return new AppError('timeout', '', { cause: err });
    }
    if (!ax.response) return new AppError('network', '', { cause: err });

    const status = ax.response.status;
    const { excType, messages } = parseFrappeErrorBody(ax.response.data);
    const kind = kindFor(status, excType);
    return new AppError(kind, messages[0] ?? '', { status, excType, messages, cause: err });
  }

  if (err instanceof Error) return new AppError('server', err.message, { cause: err });
  return new AppError('server', String(err));
}
