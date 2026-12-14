import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { BitquestUser } from './bitquest-user';

export interface BitquestUserState {
  user: BitquestUser | null;
  launchStatus: 'idle' | 'pending' | 'success' | 'error';
  launchError: string | null;
  sessionToken: string | null;
  sessionExpiresAt: number | null;
  setUser: (user: BitquestUser | null) => void;
  setLaunchStatus: (status: BitquestUserState['launchStatus'], error?: string | null) => void;
  setSession: (token: string, expiresAt: number) => void;
  clearUser: () => void;
}

export const BITQUEST_USER_STORAGE_KEY = 'bitlab.bitquest-user.v1';

const INITIAL = {
  user: null as BitquestUser | null,
  launchStatus: 'idle' as const,
  launchError: null as string | null,
  sessionToken: null as string | null,
  sessionExpiresAt: null as number | null,
};

const noopStorage: Storage = {
  length: 0,
  clear: () => {},
  getItem: () => null,
  key: () => null,
  removeItem: () => {},
  setItem: () => {},
};

export const useBitquestUserStore = create<BitquestUserState>()(
  persist(
    (set) => ({
      ...INITIAL,
      setUser: (user) => set({ user }),
      setLaunchStatus: (launchStatus, error = null) => set({ launchStatus, launchError: error }),
      setSession: (sessionToken, sessionExpiresAt) => set({ sessionToken, sessionExpiresAt }),
      clearUser: () => set({ ...INITIAL }),
    }),
    {
      name: BITQUEST_USER_STORAGE_KEY,
      storage: createJSONStorage(() =>
        typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
          ? window.sessionStorage
          : noopStorage,
      ),
      partialize: (state) => ({
        user: state.user,
        launchStatus: state.launchStatus,
        launchError: state.launchError,
        sessionToken: state.sessionToken,
        sessionExpiresAt: state.sessionExpiresAt,
      }),
      version: 1,
    },
  ),
);
