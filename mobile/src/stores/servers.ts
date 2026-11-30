import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { MobileConfig } from '@/api/server';
import { persistStorage } from './storage';

export interface ServerProfile {
  origin: string;
  config: MobileConfig;
  addedAt: number;
  lastUsedAt: number;
}

interface ServersState {
  servers: ServerProfile[];
  activeOrigin: string | null;
  upsert: (origin: string, config: MobileConfig) => void;
  setActive: (origin: string | null) => void;
  remove: (origin: string) => void;
}

export const useServers = create<ServersState>()(
  persist(
    (set) => ({
      servers: [],
      activeOrigin: null,
      upsert: (origin, config) =>
        set((s) => {
          const now = Date.now();
          const existing = s.servers.find((p) => p.origin === origin);
          const next: ServerProfile = existing
            ? { ...existing, config, lastUsedAt: now }
            : { origin, config, addedAt: now, lastUsedAt: now };
          return { servers: [next, ...s.servers.filter((p) => p.origin !== origin)] };
        }),
      setActive: (origin) => set({ activeOrigin: origin }),
      remove: (origin) =>
        set((s) => ({
          servers: s.servers.filter((p) => p.origin !== origin),
          activeOrigin: s.activeOrigin === origin ? null : s.activeOrigin,
        })),
    }),
    { name: 'servers.v1', storage: persistStorage, version: 1 },
  ),
);

export function getActiveServer(): ServerProfile | null {
  const { servers, activeOrigin } = useServers.getState();
  return servers.find((s) => s.origin === activeOrigin) ?? null;
}
