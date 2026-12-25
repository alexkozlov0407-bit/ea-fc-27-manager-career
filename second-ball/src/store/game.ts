import { create } from 'zustand';
import type { Save, Stop } from '../engine/types';
import { advanceDay, invalidate } from '../engine/season';
import { touchSquads } from '../engine/ratings';
import { setCurrency } from '../engine/util';
import { getSave, putSave } from './db';

export type Screen = 'hub' | 'squad' | 'tactics' | 'training' | 'transfers' | 'academy' | 'competitions' | 'calendar' | 'club' | 'inbox' | 'career' | 'settings';
/** Full-screen or dialog layers above the current screen. The last one is on top. */
export type Overlay =
  | { kind: 'player'; id: number }
  | { kind: 'club'; id: number }
  | { kind: 'deal'; id: number } // negotiation room for save.deals id
  | { kind: 'match'; fixtureId: number } // pre-match, live match and full time
  | { kind: 'report'; fixtureId: number } // finished match report
  | { kind: 'press' }
  | { kind: 'season-end' }
  | { kind: 'sacked' };
interface G {
  save: Save | null; rev: number; screen: Screen; tab: Record<string, string>; overlays: Overlay[]; running: boolean; toast: { id: number; text: string; tone: 'ok' | 'bad' } | null; saving: boolean;
  /** Run a mutation on the save and re-render. Every change to the save goes through here. */
  act: <T>(fn: (s: Save) => T) => T;
  go: (screen: Screen, tab?: string) => void; setTab: (screen: string, tab: string) => void;
  open: (o: Overlay) => void; close: () => void; closeAll: () => void;
  say: (text: string, tone?: 'ok' | 'bad') => void;
  load: (s: Save) => void; loadId: (id: string) => Promise<boolean>; quit: () => void; persist: (quiet?: boolean) => Promise<void>;
  /** Advance days until something needs the user (or `until` day is reached). Call again to stop early. */
  play: (until?: number) => Promise<void>; halt: () => void;
}
let run = 0;
export const useStore = create<G>((set, get) => ({
  save: null, rev: 0, screen: 'hub', tab: {}, overlays: [], running: false, toast: null, saving: false,
  act: (fn) => { const s = get().save!; const r = fn(s); set((g) => ({ rev: g.rev + 1 })); return r; },
  go: (screen, tab) => set((g) => ({ screen, overlays: [], tab: tab ? { ...g.tab, [screen]: tab } : g.tab })),
  setTab: (k, t) => set((g) => ({ tab: { ...g.tab, [k]: t } })),
  open: (o) => set((g) => ({ overlays: [...g.overlays, o] })), close: () => set((g) => ({ overlays: g.overlays.slice(0, -1) })), closeAll: () => set({ overlays: [] }),
  say: (text, tone = 'ok') => { const id = Date.now() + Math.random(); set({ toast: { id, text, tone } }); setTimeout(() => get().toast?.id === id && set({ toast: null }), 3200); },
  load: (s) => { invalidate(); touchSquads(); setCurrency(s.settings.currency); set((g) => ({ save: s, rev: g.rev + 1, screen: 'hub', overlays: [], tab: {}, running: false })); },
  loadId: async (id) => { const s = await getSave(id); if (!s) return false; get().load(s); return true; },
  quit: () => { run++; set({ save: null, overlays: [], running: false, screen: 'hub' }); },
  persist: async (quiet) => { const s = get().save; if (!s) return; set({ saving: true }); try { await putSave(s); if (!quiet) get().say('Career saved'); } catch { get().say('Could not save. Export your career from Settings instead.', 'bad'); } set({ saving: false }); },
  halt: () => { run++; set({ running: false }); },
  play: async (until) => {
    if (get().running) { get().halt(); return; } const me = ++run; set({ running: true, overlays: [] });
    for (let i = 0; i < 400 && me === run; i++) {
      const s = get().save; if (!s) break; let st: Stop = null; get().act((x) => { st = advanceDay(x); }); st = st as Stop;
      if (st) { handleStop(st); break; } if (until != null && s.day >= until) break;
      await new Promise((r) => setTimeout(r, s.settings.reducedMotion ? 10 : 110));
    }
    if (me === run) set({ running: false }); void get().persist(true);
  },
}));
function handleStop(st: NonNullable<Stop>) { const g = useStore.getState(); if (st.why === 'match') g.open({ kind: 'match', fixtureId: st.fixtureId }); else if (st.why === 'mail') { g.go('inbox', String(st.mailId)); } else if (st.why === 'season-end') g.open({ kind: 'season-end' }); else g.open({ kind: 'sacked' }); }
/** The live save. Re-renders on every act(). The object is mutated in place, so never memo on it: use rev. */
export function useGame(): [Save, number] { const rev = useStore((g) => g.rev), s = useStore((g) => g.save)!; return [s, rev]; }
export const act: G['act'] = (fn) => useStore.getState().act(fn);
export const nav = () => useStore.getState();
if (import.meta.env?.DEV && typeof window !== 'undefined') (window as any).sb = useStore;
