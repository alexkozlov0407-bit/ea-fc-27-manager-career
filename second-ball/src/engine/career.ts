import type { Save, Settings } from './types';
import { SEASON_START, buildWorld } from './world';
import { buildSeason } from './season';
import { autoPick, newTactic } from './tactics';
import { userSquad } from './ratings';
import { newObjectives } from './board';
import { initAcademy } from './academy';
import { sendMail } from './inbox';

export const defaultSettings = (): Settings => ({ currency: 'EUR', difficulty: 2, halfLength: 3, stops: { mail: true, offers: true, academy: true, contracts: true }, sound: true, windowsStrict: true, sacking: true, reducedMotion: false });
/** World with no club chosen yet. The new-career screen browses this, then calls startCareer on it. */
export function createWorld(seed = (Math.random() * 2 ** 31) | 0, season = 2026): Save {
  const s: Save = {
    v: 1, id: 'c' + Date.now().toString(36), name: '', created: Date.now(), saved: 0, seed, rng: seed, nextId: 1000, day: SEASON_START(season), season, clubId: 0,
    manager: { name: 'Alex Rowan', nat: 'ENG', rep: 40, wage: 15000, boardTrust: 60, fanMood: 60, record: { w: 0, d: 0, l: 0, gf: 0, ga: 0 }, seasons: [], trophies: [] },
    clubs: {}, players: {}, leagues: {}, comps: {}, fixtures: {}, tactics: [], activeTactic: 'a', deals: [], shortlist: [], transfers: [], scouted: {}, scouts: [], scoutMarket: [], prospects: [], staffMarket: [],
    objectives: [], ledger: [], jobOffers: [], mail: [], news: [], awards: [], retired: [], pastTables: [], settings: defaultSettings(), pressPending: null,
  };
  buildWorld(s); return s;
}
export function startCareer(s: Save, clubId: number, m: { name: string; nat: string }, settings: Settings) {
  s.clubId = clubId; const c = s.clubs[clubId]; s.name = c.name; s.settings = settings; s.manager.name = m.name; s.manager.nat = m.nat; s.manager.rep = Math.round(c.rep * 0.7);
  s.tactics = [newTactic('a', 'Plan A', '4-3-3', 'even-keel'), newTactic('b', 'Chasing a goal', '4-2-4', 'swarm'), newTactic('c', 'Protect the lead', '5-3-2', 'low-block')]; s.activeTactic = 'a';
  for (const t of s.tactics) autoPick(s, t, userSquad(s));
  buildSeason(s); initAcademy(s); newObjectives(s);
  sendMail(s, { from: 'The chair', tag: 'board', subject: `Welcome to ${c.name}`, body: `${m.name}, the keys to ${c.stadium} are yours. The squad reports back today, the transfer window is open, and we have three friendlies before the league starts. Your targets are in the office.` });
}

/** Read an exported career. Throws a plain message when the text is not one. */
export function parseCareer(text: string): Save {
  let s: Save; try { s = JSON.parse(text.trim()); } catch { throw new Error('That is not a Second Ball career file.'); }
  if (s?.v !== 1 || !s.clubs || !s.players || !s.clubs[s.clubId] || !s.fixtures) throw new Error('That is not a Second Ball career file.');
  s.settings = { ...defaultSettings(), ...s.settings }; return s;
}
