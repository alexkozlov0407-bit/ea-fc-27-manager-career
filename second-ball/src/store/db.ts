import Dexie, { type Table } from 'dexie';
import type { Save } from '../engine/types';
export interface SlotInfo { id: string; name: string; club: string; clubId: number; colors: [string, string]; crest: number; code: string; season: number; day: number; saved: number; manager: string; record: string }
class DB extends Dexie { slots!: Table<SlotInfo, string>; saves!: Table<{ id: string; json: string }, string>; constructor() { super('second-ball'); this.version(1).stores({ slots: 'id, saved', saves: 'id' }); } }
let db: DB | null = null; const mem = { slots: new Map<string, SlotInfo>(), saves: new Map<string, string>() };
export let persistent = true; // false when the browser blocks IndexedDB: saves then last until the tab closes
async function open() { if (!persistent) return null; if (db) return db; try { const d = new DB(); await d.open(); db = d; return d; } catch { persistent = false; return null; } }
export const infoOf = (s: Save): SlotInfo => { const c = s.clubs[s.clubId], r = s.manager.record; return { id: s.id, name: s.name, club: c.name, clubId: c.id, colors: c.colors, crest: c.crest, code: c.code, season: s.season, day: s.day, saved: Date.now(), manager: s.manager.name, record: `${r.w}-${r.d}-${r.l}` }; };
// three decimals is plenty and keeps saves small
export const pack = (s: Save) => JSON.stringify(s, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v));
export async function putSave(s: Save) { s.saved = Date.now(); const i = infoOf(s), json = pack(s), d = await open(); if (d) { try { await d.transaction('rw', d.slots, d.saves, async () => { await d.slots.put(i); await d.saves.put({ id: s.id, json }); }); return; } catch { persistent = false; } } mem.slots.set(s.id, i); mem.saves.set(s.id, json); }
export async function listSaves(): Promise<SlotInfo[]> { const d = await open(); const a = d ? await d.slots.toArray() : [...mem.slots.values()]; return a.sort((x, y) => y.saved - x.saved); }
export async function getSave(id: string): Promise<Save | null> { const d = await open(); const j = d ? (await d.saves.get(id))?.json : mem.saves.get(id); return j ? JSON.parse(j) : null; }
export async function deleteSave(id: string) { const d = await open(); if (d) { await d.slots.delete(id); await d.saves.delete(id); } mem.slots.delete(id); mem.saves.delete(id); }
