import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState, type AppStateStatus } from 'react-native';

import { toAppError } from '@/api/errors';

export const STALE = {
  master: 5 * 60_000, // Customer, Item, Company…
  transaction: 30_000, // Sales Order lists/details
  context: 5 * 60_000,
} as const;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE.transaction,
      gcTime: 10 * 60_000,
      // Only transient failures (network, timeout, 429, 502–504) are retried, max 3 times.
      retry: (failureCount, error) => failureCount < 3 && toAppError(error).isTransient,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      refetchOnReconnect: true,
      networkMode: 'online',
    },
    mutations: {
      // Never auto-retry writes (duplicate-transaction prevention).
      retry: false,
      networkMode: 'online',
    },
  },
});

let wired = false;
/** Connect React Query to device connectivity and app foreground state. */
export function wireQueryClientToDevice() {
  if (wired) return;
  wired = true;
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }),
  );
  AppState.addEventListener('change', (status: AppStateStatus) => {
    focusManager.setFocused(status === 'active');
  });
}
