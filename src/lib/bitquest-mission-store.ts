import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { BitquestMission } from './bitquest-bridge';

export interface BitquestMissionState {
  mission: BitquestMission | null;
  isBannerCollapsed: boolean;
  lastTxid: string | null;
  lastBolt11: string | null;
  lastBlockHash: string | null;
  lastScid: string | null;
  lastAddress: string | null;
  setMission: (mission: BitquestMission | null) => void;
  clearMission: () => void;
  setBannerCollapsed: (collapsed: boolean) => void;
  setLastTxid: (txid: string) => void;
  setLastBolt11: (bolt11: string) => void;
  setLastBlockHash: (hash: string) => void;
  setLastScid: (scid: string) => void;
  setLastAddress: (address: string) => void;
}

const INITIAL_STATE = {
  mission: null,
  isBannerCollapsed: false,
  lastTxid: null,
  lastBolt11: null,
  lastBlockHash: null,
  lastScid: null,
  lastAddress: null,
} as const;

export const BITQUEST_MISSION_STORAGE_KEY = 'bitlab.bitquest-mission.v1';

export const useBitquestMissionStore = create<BitquestMissionState>()(
  persist(
    (set) => ({
      ...INITIAL_STATE,
      setMission: (mission) => set({ mission, isBannerCollapsed: false }),
      clearMission: () => set({ ...INITIAL_STATE }),
      setBannerCollapsed: (isBannerCollapsed) => set({ isBannerCollapsed }),
      setLastTxid: (lastTxid) => set({ lastTxid }),
      setLastBolt11: (lastBolt11) => set({ lastBolt11 }),
      setLastBlockHash: (lastBlockHash) => set({ lastBlockHash }),
      setLastScid: (lastScid) => set({ lastScid }),
      setLastAddress: (lastAddress) => set({ lastAddress }),
    }),
    {
      name: BITQUEST_MISSION_STORAGE_KEY,
      storage: createJSONStorage(() =>
        typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
          ? window.sessionStorage
          : noopStorage,
      ),
      partialize: (state) => ({
        mission: state.mission,
        isBannerCollapsed: state.isBannerCollapsed,
        lastTxid: state.lastTxid,
        lastBolt11: state.lastBolt11,
        lastBlockHash: state.lastBlockHash,
        lastScid: state.lastScid,
        lastAddress: state.lastAddress,
      }),
      version: 1,
    },
  ),
);

export function selectCurrentProofValue(state: BitquestMissionState): string | null {
  const m = state.mission;
  if (!m) return null;
  switch (m.kind) {
    case 'TX':
      return state.lastTxid;
    case 'BLOCK':
      return state.lastBlockHash;
    case 'INVOICE':
      return state.lastBolt11;
    case 'CHANNEL':
      return state.lastScid;
    case 'ADDRESS':
      return state.lastAddress;
  }
}

const noopStorage: Storage = {
  length: 0,
  clear: () => {},
  getItem: () => null,
  key: () => null,
  removeItem: () => {},
  setItem: () => {},
};
