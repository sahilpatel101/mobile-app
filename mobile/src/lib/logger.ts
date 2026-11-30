/**
 * Central logger. Redacts secrets/PII before anything leaves this module.
 * In production only warn/error are emitted; a remote sink can be plugged in via setLogSink.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
export type LogSink = (level: Level, message: string, context?: unknown) => void;

const SENSITIVE_KEYS =
  /^(authorization|access_?token|refresh_?token|id_?token|code|code_?verifier|password|pwd|secret|client_?secret|api_?key|api_?secret|cookie|sid)$/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/g;
const TOKEN_PARAM = /([?&](?:code|access_token|refresh_token|token|code_verifier)=)[^&\s]+/gi;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[depth]';
  if (typeof value === 'string') {
    return value
      .replace(BEARER, 'Bearer [REDACTED]')
      .replace(TOKEN_PARAM, '$1[REDACTED]')
      .replace(EMAIL, '[email]');
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error) {
    return { name: value.name, message: redact(value.message, depth + 1) };
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.test(k) ? '[REDACTED]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

let verbose = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
let sink: LogSink | null = null;

export function setLogSink(next: LogSink | null) {
  sink = next;
}
export function setVerboseLogging(on: boolean) {
  verbose = on;
}

function emit(level: Level, message: string, context?: unknown) {
  if (!verbose && (level === 'debug' || level === 'info')) return;
  const safeMsg = redact(message) as string;
  const safeCtx = context === undefined ? undefined : redact(context);
  sink?.(level, safeMsg, safeCtx);
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  if (safeCtx === undefined) fn(`[${level}] ${safeMsg}`);
  else fn(`[${level}] ${safeMsg}`, safeCtx);
}

export const logger = {
  debug: (m: string, c?: unknown) => emit('debug', m, c),
  info: (m: string, c?: unknown) => emit('info', m, c),
  warn: (m: string, c?: unknown) => emit('warn', m, c),
  error: (m: string, c?: unknown) => emit('error', m, c),
};
