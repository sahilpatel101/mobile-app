import { create, isAxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';

import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { toAppError } from './errors';
import type { TokenManager } from './tokenManager';

interface RetriableConfig extends InternalAxiosRequestConfig {
  _authRetried?: boolean;
  _usedToken?: string;
}

/**
 * Authenticated client for one ERPNext site.
 * Every error leaving this client is an AppError.
 * Writes are NEVER retried here, except the single replay after a 401 → token refresh,
 * which is safe because a 401 means the server rejected the request before executing it.
 */
export function createHttpClient(origin: string, tokens: TokenManager): AxiosInstance {
  const http = create({
    baseURL: origin,
    timeout: env.requestTimeoutMs,
    headers: { Accept: 'application/json' },
  });

  http.interceptors.request.use(async (config: RetriableConfig) => {
    const token = await tokens.getAccessToken();
    config.headers.set('Authorization', `Bearer ${token}`);
    config._usedToken = token;
    return config;
  });

  http.interceptors.response.use(
    (res) => res,
    async (error: unknown) => {
      const appErr = toAppError(error);
      const config = (isAxiosError(error) ? error.config : undefined) as
        RetriableConfig | undefined;

      if (appErr.kind === 'auth' && appErr.status === 401 && config && !config._authRetried) {
        config._authRetried = true;
        try {
          await tokens.refresh(config._usedToken);
        } catch (refreshErr) {
          throw toAppError(refreshErr);
        }
        return http.request(config);
      }

      if (appErr.kind !== 'validation' && appErr.kind !== 'cancelled') {
        logger.warn(`HTTP ${config?.method?.toUpperCase()} ${config?.url} failed`, {
          kind: appErr.kind,
          status: appErr.status,
          excType: appErr.excType,
        });
      }
      throw appErr;
    },
  );

  return http;
}
