import type { AxiosInstance } from 'axios';

import { AppError } from './errors';
import { createHttpClient } from './http';
import { TokenManager } from './tokenManager';

/**
 * The active, authenticated connection to one ERPNext site.
 * Feature code never touches this directly — use the functions in ./frappe.ts.
 */
export interface Connection {
  origin: string;
  tokens: TokenManager;
  http: AxiosInstance;
}

let active: Connection | null = null;

export function connect(tokens: TokenManager): Connection {
  active = { origin: tokens.origin, tokens, http: createHttpClient(tokens.origin, tokens) };
  return active;
}

export function disconnect() {
  active = null;
}

export function getConnection(): Connection {
  if (!active) throw new AppError('auth', '');
  return active;
}

export function hasConnection(): boolean {
  return active !== null;
}
