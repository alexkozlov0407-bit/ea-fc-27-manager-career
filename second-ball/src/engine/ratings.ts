import type { Attr, Attrs, Club, Player, Pos, Save, Tactic } from './types';
import { ageOn, avg, clamp, nice } from './util';

export const ATTR_LABEL: Record<Attr, string> = {
  pace: 'Pace', stamina: 'Stamina', strength: 'Strength', agility: 'Agility', jumping: 'Jumping', finishing: 'Finishing', longShots: 'Long shots',
  shortPass: 'Short passing', longPass: 'Long passing', crossing: 'Crossing', vision: 'Vision', dribbling: 'Dribbling', firstTouch: 'First touch',
  tackling: 'Tackling', marking: 'Marking', heading: 'Heading', positioning: 'Positioning', composure: 'Composure', workRate: 'Work rate', setPieces: 'Set pieces',
  reflexes: 'Reflexes', handling: 'Handling', command: 'Command of area', kicking: 'Kicking',
};
export const ATTR_GROUPS: { name: string; attrs: Attr[] }[] = [
  { name: 'Physical', attrs: ['pace', 'stamina', 'strength', 'agility', 'jumping'] },
  { name: 'On the ball', attrs: ['firstTouch', 'dribbling', 'shortPass', 'longPass', 'crossing', 'vision'] },
  { name: 'Attacking', attrs: ['finishing', 'longShots', 'heading', 'setPieces'] },
  { name: 'Defending', attrs: ['tackling', 'marking', 'positioning'] },
  { name: 'Mental', attrs: ['composure', 'workRate'] },
  { name: 'Goalkeeping', attrs: ['reflexes', 'handling', 'command', 'kicking'] },
];
type W = Partial<Record<Attr, number>>;
export const WEIGHTS: Record<Pos, W> = {
  GK: { reflexes: 30, handling: 25, command: 20, positioning: 10, kicking: 8, composure: 7 },
  CB: { tackling: 20, marking: 20, positioning: 14, heading: 13, strength: 12, jumping: 6, pace: 6, shortPass: 5, composure: 4 },
  RB: { pace: 15, tackling: 16, marking: 12, positioning: 9, crossing: 12, stamina: 11, shortPass: 9, workRate: 7, dribbling: 6, agility: 3 },
  LB: { pace: 15, tackling: 16, marking: 12, positioning: 9, crossing: 12, stamina: 11, shortPass: 9, workRate: 7, dribbling: 6, agility: 3 },
  DM: { tackling: 18, positioning: 16, marking: 12, shortPass: 15, longPass: 8, workRate: 9, strength: 8, stamina: 8, firstTouch: 6 },
  CM: { shortPass: 19, vision: 13, firstTouch: 13, stamina: 11, workRate: 9, longPass: 10, tackling: 8, dribbling: 8, positioning: 5, longShots: 4 },
  AM: { vision: 17, firstTouch: 16, shortPass: 16, dribbling: 16, finishing: 10, longShots: 8, agility: 8, composure: 9 },
  RW: { pace: 18, dribbling: 20, crossing: 14, firstTouch: 11, finishing: 11, agility: 10, shortPass: 8, vision: 8 },
  LW: { pace: 18, dribbling: 20, crossing: 14, firstTouch: 11, finishing: 11, agility: 10, shortPass: 8, vision: 8 },
  ST: { finishing: 28, composure: 13, pace: 13, heading: 10, firstTouch: 11, strength: 9, dribbling: 9, longShots: 7 },
};
export function ratingAt(a: Attrs, pos: Pos): number {
  const w = WEIGHTS[pos]; let t = 0, n = 0;
  for (const k in w) { const x = w[k as Attr]!; t += a[k as Attr] * x; n += x; }
  return t / n;
}
const SIDE: Partial<Record<Pos, Pos[]>> = { RB: ['LB', 'CB'], LB: ['RB', 'CB'], CB: ['DM', 'RB', 'LB'], DM: ['CM', 'CB'], CM: ['DM', 'AM'], AM: ['CM', 'RW', 'LW', 'ST'], RW: ['LW', 'AM', 'ST'], LW: ['RW', 'AM', 'ST'], ST: ['AM', 'RW', 'LW'] };
/** 1 = natural, lower = out of position. */
export function posFit(p: Player, pos: Pos): number {
  if (p.pos === pos || p.alt.includes(pos)) return 1;
  if (p.pos === 'GK' || pos === 'GK') return 0.35;
  return SIDE[p.pos]?.includes(pos) || p.alt.some((a) => SIDE[a]?.includes(pos)) ? 0.93 : 0.82;
}
/** Whole-number rating for a player in a position, including the out-of-position penalty. */
export const ovrAt = (p: Player, pos: Pos) => Math.round(ratingAt(p.attrs, pos) * posFit(p, pos));
export function refreshOvr(p: Player) { p.ovr = Math.round(ratingAt(p.attrs, p.pos)); if (p.pot < p.ovr) p.pot = p.ovr; }

/** Match-day strength: rating x condition (fitness, sharpness, morale, role familiarity). */
export function effective(p: Player, pos: Pos, role?: string): number {
  const fit = 0.8 + 0.2 * clamp(p.fitness / 90, 0, 1), sh = 0.95 + 0.05 * (p.sharpness / 100), mo = 0.96 + 0.08 * (p.morale / 100);
  const fam = role ? 0.97 + 0.04 * ((p.roleFam[role] ?? 35) / 100) : 1;
  return ratingAt(p.attrs, pos) * posFit(p, pos) * fit * sh * mo * fam;
}

export interface Trait { id: string; name: string; text: string; pos: Pos[]; key: Attr }
export const TRAITS: Trait[] = [
  { id: 'cold-finisher', name: 'Cold finisher', text: 'Better odds one on one with the keeper.', pos: ['ST', 'RW', 'LW', 'AM'], key: 'finishing' },
  { id: 'thirty-yarder', name: 'Thirty-yarder', text: 'Dangerous from outside the box.', pos: ['CM', 'AM', 'ST', 'DM'], key: 'longShots' },
  { id: 'lockpicker', name: 'Lockpicker', text: 'Finds passes through a set defence.', pos: ['AM', 'CM', 'DM'], key: 'vision' },
  { id: 'metronome', name: 'Metronome', text: 'Rarely gives the ball away under pressure.', pos: ['CM', 'DM', 'CB'], key: 'shortPass' },
  { id: 'switch-play', name: 'Switch of play', text: 'Hits accurate long diagonals.', pos: ['CB', 'DM', 'CM', 'RB', 'LB'], key: 'longPass' },
  { id: 'chalk-boots', name: 'Chalk on the boots', text: 'Beats full-backs on the outside.', pos: ['RW', 'LW', 'RB', 'LB'], key: 'dribbling' },
  { id: 'whipped-ball', name: 'Whipped ball', text: 'Crosses reach their target more often.', pos: ['RW', 'LW', 'RB', 'LB'], key: 'crossing' },
  { id: 'afterburner', name: 'Afterburner', text: 'Extra speed in behind.', pos: ['RW', 'LW', 'ST', 'RB', 'LB'], key: 'pace' },
  { id: 'back-post', name: 'Back-post threat', text: 'Attacks crosses and corners.', pos: ['ST', 'CB'], key: 'heading' },
  { id: 'brick-wall', name: 'Brick wall', text: 'Wins physical duels.', pos: ['CB', 'DM', 'ST'], key: 'strength' },
  { id: 'reads-it', name: 'Reads the game', text: 'More interceptions.', pos: ['CB', 'DM', 'RB', 'LB', 'CM'], key: 'positioning' },
  { id: 'clean-tackler', name: 'Clean tackler', text: 'Fewer fouls and cards.', pos: ['CB', 'DM', 'RB', 'LB'], key: 'tackling' },
  { id: 'big-lungs', name: 'Big lungs', text: 'Tires more slowly.', pos: ['CM', 'DM', 'RB', 'LB', 'AM', 'RW', 'LW'], key: 'stamina' },
  { id: 'dead-ball', name: 'Dead-ball specialist', text: 'Better free kicks, corners and penalties.', pos: ['AM', 'CM', 'RW', 'LW', 'LB', 'RB'], key: 'setPieces' },
  { id: 'cat', name: 'Cat reflexes', text: 'Saves close-range shots.', pos: ['GK'], key: 'reflexes' },
  { id: 'boss-of-box', name: 'Boss of the box', text: 'Claims crosses and corners.', pos: ['GK'], key: 'command' },
  { id: 'quarterback', name: 'Launchpad', text: 'Starts attacks with long kicks.', pos: ['GK'], key: 'kicking' },
];
export const traitById = (id: string) => TRAITS.find((t) => t.id === id);

/** Market value in EUR. */
export function calcValue(p: Player, day: number, season: number): number {
  const age = ageOn(p.born, day);
  const base = Math.pow(Math.max(1, p.ovr - 42) / 10, 4.3) * 125_000; // 60~1.6m 70~10m 80~33m 90~95m before age
  const ageF = age <= 21 ? 1.25 : age <= 25 ? 1.3 : age <= 28 ? 1.12 : age <= 30 ? 0.82 : age <= 32 ? 0.5 : age <= 34 ? 0.28 : 0.13;
  const potF = age < 27 ? 1 + Math.max(0, p.pot - p.ovr) * 0.055 : 1;
  const left = p.contract ? p.contract.until - season : 0;
  const conF = !p.contract ? 0.8 : left <= 1 ? 0.72 : left === 2 ? 0.92 : 1.04;
  const form = p.form.length >= 3 ? 1 + (avg(p.form) - 6.7) * 0.08 : 1;
  return nice(Math.max(15_000, base * ageF * potF * conF * clamp(form, 0.85, 1.2) * (p.pos === 'GK' ? 0.7 : 1)));
}
/** Fair weekly wage. */
export const fairWage = (ovr: number, age: number, clubRep = 60) => nice(Math.max(250, Math.pow(Math.max(1, ovr - 40) / 10, 3.35) * 1500 * (0.75 + clubRep / 200) * (age < 21 ? 0.55 : age > 32 ? 0.85 : 1)));

export function clubPlayers(s: Save, clubId: number): Player[] { return squadIndex(s).get(clubId) ?? []; }
// Squad index: rebuilt when invalidated. Call touchSquads() after changing any player's clubId/academy flag.
let idxFor: Save | null = null, idx = new Map<number, Player[]>();
export function touchSquads() { idxFor = null; }
function squadIndex(s: Save) {
  if (idxFor === s) return idx;
  idx = new Map(); idxFor = s;
  for (const k in s.players) { const p = s.players[k]; if (p.clubId != null && !p.academy) { const a = idx.get(p.clubId); a ? a.push(p) : idx.set(p.clubId, [p]); } }
  return idx;
}
export const userSquad = (s: Save) => clubPlayers(s, s.clubId);
export const academySquad = (s: Save) => Object.values(s.players).filter((p) => p.academy && p.clubId === s.clubId);
export const available = (p: Player) => !p.injury && p.suspended <= 0 && !p.academy;
export const userTactic = (s: Save): Tactic => s.tactics.find((t) => t.id === s.activeTactic) ?? s.tactics[0];
export const fullName = (p: Player) => `${p.first} ${p.last}`;
export const shortName = (p: Player) => `${p.first[0]}. ${p.last}`;
export const avgRating = (p: Player) => (p.stats.apps ? p.stats.ratingSum / p.stats.apps : 0);

/** Attack / midfield / defence line ratings from a team sheet. */
export function lineRatings(s: Save, t: Tactic): { att: number; mid: number; def: number; ovr: number } {
  const g = { att: [] as number[], mid: [] as number[], def: [] as number[] };
  t.slots.forEach((sl, i) => { const p = t.xi[i] != null ? s.players[t.xi[i]!] : null; const v = p ? ovrAt(p, sl.pos) : 30; (['ST', 'RW', 'LW'].includes(sl.pos) ? g.att : ['AM', 'CM', 'DM'].includes(sl.pos) ? g.mid : g.def).push(v); });
  const r = (a: number[]) => Math.round(avg(a.length ? a : [...g.mid, ...g.def]));
  return { att: r(g.att), mid: r(g.mid), def: r(g.def), ovr: Math.round(avg([...g.att, ...g.mid, ...g.def])) };
}
export function clubLines(s: Save, c: Club) { return lineRatings(s, c.id === s.clubId ? userTactic(s) : c.tactic); }
