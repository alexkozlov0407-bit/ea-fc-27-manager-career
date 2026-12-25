import type { Duty, Player, Pos, Save, Slot, Tactic } from './types';
import { ovrAt, available, effective } from './ratings';

export interface Role { id: string; name: string; pos: Pos[]; duties: Duty[]; text: string; /** movement hints for the match engine: how far the player roams from the slot with/without the ball */ push: number; tuck: number; runs: number; press: number }
// push = extra metres upfield in possession, tuck = move inside (+) or hug the line (-), runs = tendency to run beyond, press = defensive aggression. All -1..1
const R = (id: string, name: string, pos: Pos[], duties: Duty[], push: number, tuck: number, runs: number, press: number, text: string): Role => ({ id, name, pos, duties, push, tuck, runs, press, text });
export const ROLES: Role[] = [
  R('keeper', 'Goalkeeper', ['GK'], ['defend'], 0, 0, 0, 0, 'Stays home and keeps the ball out.'),
  R('sweeper-keeper', 'Sweeper keeper', ['GK'], ['defend', 'support'], 0.4, 0, 0, 0.3, 'Holds a high position and clears behind the line.'),
  R('full-back', 'Full-back', ['RB', 'LB'], ['defend', 'support', 'attack'], 0.3, 0, 0.2, 0, 'Defends the flank first, overlaps when it is on.'),
  R('wing-back', 'Wing-back', ['RB', 'LB'], ['support', 'attack'], 0.8, -0.4, 0.6, 0.2, 'Provides the width for the whole side.'),
  R('inverted-back', 'Inverted back', ['RB', 'LB'], ['defend', 'support'], 0.4, 0.9, 0.1, 0.2, 'Steps into midfield when you have the ball.'),
  R('centre-back', 'Centre-back', ['CB'], ['defend'], 0, 0, 0, 0, 'Holds the line and marks the striker.'),
  R('stopper', 'Stopper', ['CB'], ['defend'], 0.1, 0, 0, 0.8, 'Steps out early to meet the ball.'),
  R('ball-player', 'Ball-playing back', ['CB'], ['defend', 'support'], 0.3, 0, 0, 0, 'Breaks lines from deep with passes.'),
  R('anchor', 'Anchor', ['DM'], ['defend'], -0.1, 0, 0, 0.1, 'Never leaves the space in front of the defence.'),
  R('ball-winner', 'Ball winner', ['DM', 'CM'], ['defend', 'support'], 0, 0, 0, 0.9, 'Hunts the ball and gives it simply.'),
  R('deep-playmaker', 'Deep playmaker', ['DM', 'CM'], ['defend', 'support'], 0, 0.1, -0.1, 0, 'Runs the game from deep.'),
  R('central-mid', 'Central midfielder', ['CM'], ['defend', 'support', 'attack'], 0.2, 0, 0.1, 0.2, 'Does a bit of everything.'),
  R('box-to-box', 'Box-to-box', ['CM'], ['support'], 0.6, 0, 0.6, 0.5, 'Covers both penalty areas.'),
  R('half-space', 'Channel runner', ['CM', 'AM'], ['support', 'attack'], 0.7, -0.3, 0.7, 0.2, 'Drifts into the gap between full-back and centre-back.'),
  R('playmaker', 'Playmaker', ['AM', 'CM'], ['support', 'attack'], 0.3, 0.2, 0, -0.2, 'Everything goes through them.'),
  R('shadow-striker', 'Shadow striker', ['AM'], ['attack'], 0.8, 0.1, 0.9, 0.4, 'Arrives late in the box.'),
  R('winger', 'Winger', ['RW', 'LW'], ['support', 'attack'], 0.5, -0.8, 0.5, 0.1, 'Stays wide, beats a player and crosses.'),
  R('inside-forward', 'Inside forward', ['RW', 'LW'], ['support', 'attack'], 0.7, 0.8, 0.8, 0.1, 'Cuts in to shoot.'),
  R('wide-mid', 'Wide midfielder', ['RW', 'LW'], ['defend', 'support'], 0.1, -0.2, 0.1, 0.4, 'Works back to help the full-back.'),
  R('striker', 'Striker', ['ST'], ['support', 'attack'], 0.3, 0, 0.5, 0.1, 'Leads the line.'),
  R('poacher', 'Poacher', ['ST'], ['attack'], 0.6, 0, 1, -0.4, 'Lives on the last shoulder.'),
  R('target-man', 'Target forward', ['ST'], ['support', 'attack'], 0.2, 0, 0.1, 0, 'Holds the ball up and wins headers.'),
  R('false-nine', 'False nine', ['ST'], ['support'], -0.7, 0, -0.3, 0.1, 'Drops into midfield and drags a centre-back out.'),
  R('pressing-forward', 'Pressing forward', ['ST'], ['defend', 'support', 'attack'], 0.2, 0, 0.4, 1, 'First defender when the ball is lost.'),
];
export const roleById = (id: string) => ROLES.find((r) => r.id === id) ?? ROLES[0];
export const rolesFor = (pos: Pos) => ROLES.filter((r) => r.pos.includes(pos));
const DEF: Record<Pos, [string, Duty]> = { GK: ['keeper', 'defend'], RB: ['full-back', 'support'], LB: ['full-back', 'support'], CB: ['centre-back', 'defend'], DM: ['anchor', 'defend'], CM: ['central-mid', 'support'], AM: ['playmaker', 'support'], RW: ['winger', 'attack'], LW: ['winger', 'attack'], ST: ['striker', 'attack'] };

type F = [Pos, number, number][];
const back4: F = [['GK', 50, 4], ['LB', 14, 26], ['CB', 37, 20], ['CB', 63, 20], ['RB', 86, 26]];
const back3: F = [['GK', 50, 4], ['CB', 28, 20], ['CB', 50, 18], ['CB', 72, 20]];
export const FORMATIONS: Record<string, F> = {
  '4-3-3': [...back4, ['DM', 50, 38], ['CM', 32, 50], ['CM', 68, 50], ['LW', 16, 74], ['RW', 84, 74], ['ST', 50, 84]],
  '4-2-3-1': [...back4, ['DM', 37, 40], ['DM', 63, 40], ['AM', 50, 64], ['LW', 16, 66], ['RW', 84, 66], ['ST', 50, 84]],
  '4-4-2': [...back4, ['CM', 38, 47], ['CM', 62, 47], ['LW', 13, 54], ['RW', 87, 54], ['ST', 39, 82], ['ST', 61, 82]],
  '4-4-1-1': [...back4, ['CM', 38, 45], ['CM', 62, 45], ['LW', 13, 52], ['RW', 87, 52], ['AM', 50, 67], ['ST', 50, 85]],
  '4-1-2-1-2': [...back4, ['DM', 50, 36], ['CM', 30, 50], ['CM', 70, 50], ['AM', 50, 65], ['ST', 38, 83], ['ST', 62, 83]],
  '4-5-1': [...back4, ['CM', 50, 42], ['CM', 32, 50], ['CM', 68, 50], ['LW', 12, 58], ['RW', 88, 58], ['ST', 50, 83]],
  '4-3-2-1': [...back4, ['CM', 50, 42], ['CM', 28, 47], ['CM', 72, 47], ['AM', 36, 67], ['AM', 64, 67], ['ST', 50, 85]],
  '4-2-4': [...back4, ['CM', 38, 43], ['CM', 62, 43], ['LW', 12, 74], ['RW', 88, 74], ['ST', 38, 84], ['ST', 62, 84]],
  '3-5-2': [...back3, ['LB', 9, 48], ['RB', 91, 48], ['DM', 50, 38], ['CM', 33, 52], ['CM', 67, 52], ['ST', 39, 83], ['ST', 61, 83]],
  '3-4-3': [...back3, ['LB', 9, 47], ['RB', 91, 47], ['CM', 39, 45], ['CM', 61, 45], ['LW', 20, 74], ['RW', 80, 74], ['ST', 50, 84]],
  '3-4-2-1': [...back3, ['LB', 9, 47], ['RB', 91, 47], ['CM', 39, 43], ['CM', 61, 43], ['AM', 35, 67], ['AM', 65, 67], ['ST', 50, 85]],
  '5-3-2': [['GK', 50, 4], ['LB', 9, 30], ['CB', 29, 19], ['CB', 50, 17], ['CB', 71, 19], ['RB', 91, 30], ['CM', 50, 42], ['CM', 30, 48], ['CM', 70, 48], ['ST', 39, 80], ['ST', 61, 80]],
};
export const slotsFor = (f: string): Slot[] => FORMATIONS[f].map(([pos, x, y]) => ({ pos, x, y, role: DEF[pos][0], duty: DEF[pos][1] }));

export interface Style { id: string; name: string; text: string; set: Pick<Tactic, 'mentality' | 'press' | 'line' | 'width' | 'tempo' | 'directness' | 'buildUp' | 'onLoss' | 'onWin'>; roles: Partial<Record<Pos, string>> }
export const STYLES: Style[] = [
  { id: 'carousel', name: 'Carousel', text: 'Short passes, patient movement, keep the ball until a gap opens.', set: { mentality: 0, press: 70, line: 68, width: 62, tempo: 42, directness: 18, buildUp: 'short', onLoss: 'counterpress', onWin: 'keep' }, roles: { GK: 'sweeper-keeper', CB: 'ball-player', RB: 'inverted-back', LB: 'inverted-back', DM: 'deep-playmaker', AM: 'playmaker', RW: 'winger', LW: 'winger', ST: 'false-nine' } },
  { id: 'swarm', name: 'Swarm', text: 'Win it back high within seconds, then go for the throat.', set: { mentality: 1, press: 92, line: 78, width: 50, tempo: 80, directness: 55, buildUp: 'mixed', onLoss: 'counterpress', onWin: 'counter' }, roles: { GK: 'sweeper-keeper', CB: 'stopper', RB: 'wing-back', LB: 'wing-back', DM: 'ball-winner', CM: 'box-to-box', AM: 'shadow-striker', RW: 'inside-forward', LW: 'inside-forward', ST: 'pressing-forward' } },
  { id: 'touchlines', name: 'Touchlines', text: 'Stretch the pitch and load the box with crosses.', set: { mentality: 1, press: 55, line: 56, width: 92, tempo: 62, directness: 48, buildUp: 'mixed', onLoss: 'regroup', onWin: 'counter' }, roles: { RB: 'wing-back', LB: 'wing-back', RW: 'winger', LW: 'winger', ST: 'target-man' } },
  { id: 'low-block', name: 'Low block', text: 'Two tight banks, no space in behind, take what comes.', set: { mentality: -2, press: 20, line: 18, width: 30, tempo: 35, directness: 60, buildUp: 'long', onLoss: 'regroup', onWin: 'keep' }, roles: { DM: 'anchor', CM: 'ball-winner', RW: 'wide-mid', LW: 'wide-mid', ST: 'target-man' } },
  { id: 'spring-trap', name: 'Spring trap', text: 'Sit in, win it, and release runners in three passes.', set: { mentality: -1, press: 38, line: 34, width: 52, tempo: 85, directness: 82, buildUp: 'mixed', onLoss: 'regroup', onWin: 'counter' }, roles: { DM: 'ball-winner', CM: 'box-to-box', RW: 'inside-forward', LW: 'inside-forward', ST: 'poacher' } },
  { id: 'even-keel', name: 'Even keel', text: 'No extremes. A sound base for any squad.', set: { mentality: 0, press: 50, line: 50, width: 50, tempo: 50, directness: 45, buildUp: 'mixed', onLoss: 'regroup', onWin: 'keep' }, roles: {} },
];
export function applyStyle(t: Tactic, id: string) { const s = STYLES.find((x) => x.id === id); if (!s) return; Object.assign(t, s.set); t.slots.forEach((sl) => { const r = s.roles[sl.pos]; if (r) { sl.role = r; const d = roleById(r).duties; if (!d.includes(sl.duty)) sl.duty = d[d.length - 1]; } }); }

export function newTactic(id: string, name: string, formation = '4-3-3', style = 'even-keel'): Tactic {
  const t: Tactic = { id, name, formation, slots: slotsFor(formation), xi: Array(11).fill(null), bench: [], mentality: 0, press: 50, line: 50, width: 50, tempo: 50, directness: 45, buildUp: 'mixed', onLoss: 'regroup', onWin: 'keep', captain: null, penalties: null, freeKicks: null, cornersL: null, cornersR: null, familiarity: 45 };
  applyStyle(t, style); return t;
}
/** Swap formation while keeping as many players as sensible in the side. */
export function setFormation(s: Save, t: Tactic, formation: string) { const keep = t.xi.filter((x): x is number => x != null); t.formation = formation; t.slots = slotsFor(formation); t.familiarity = Math.max(15, t.familiarity - 20); assign(t, keep.map((id) => s.players[id]).filter(Boolean), (p, pos) => ovrAt(p, pos)); fillTakers(s, t); }

function assign(t: Tactic, pool: Player[], score: (p: Player, pos: Pos) => number) {
  // greedy best (slot, player) pairs, then pairwise swaps to polish
  const pairs: [number, number, number][] = [];
  const sc = t.slots.map((sl, i) => pool.map((p, j) => { const v = score(p, sl.pos); pairs.push([v, i, j]); return v; }));
  pairs.sort((a, b) => b[0] - a[0]);
  const xi: number[] = Array(11).fill(-1), used = new Set<number>();
  for (const [, i, j] of pairs) if (xi[i] < 0 && !used.has(j)) { xi[i] = j; used.add(j); }
  for (let pass = 0; pass < 3; pass++) for (let a = 0; a < 11; a++) {
    for (let b = a + 1; b < 11; b++) if (xi[a] >= 0 && xi[b] >= 0 && sc[a][xi[b]] + sc[b][xi[a]] > sc[a][xi[a]] + sc[b][xi[b]] + 0.01) [xi[a], xi[b]] = [xi[b], xi[a]];
    for (let j = 0; j < pool.length; j++) if (!used.has(j) && xi[a] >= 0 && sc[a][j] > sc[a][xi[a]] + 0.01) { used.delete(xi[a]); used.add(j); xi[a] = j; }
  }
  t.xi = xi.map((j) => (j < 0 ? null : pool[j].id));
}
/** Pick the best available XI, bench and set-piece takers. Used by the AI and the "Pick for me" button. */
export function autoPick(s: Save, t: Tactic, squad: Player[], mode: 'best' | 'fresh' | 'rotate' = 'best') {
  let pool = squad.filter(available);
  if (pool.length < 11) pool = squad.filter((p) => !p.injury && !p.academy);
  if (pool.length < 11) pool = squad.filter((p) => !p.academy);
  assign(t, pool, (p, pos) => effective(p, pos) - (mode === 'fresh' ? Math.max(0, 92 - p.fitness) * 0.8 : mode === 'rotate' ? (p.contract?.role === 'star' ? 9 : p.contract?.role === 'starter' ? 5 : 0) : Math.max(0, 70 - p.fitness) * 0.5));
  const inXi = new Set(t.xi), rest = pool.filter((p) => !inXi.has(p.id)).sort((a, b) => b.ovr - a.ovr);
  const gk = rest.find((p) => p.pos === 'GK'); t.bench = [...(gk ? [gk] : []), ...rest.filter((p) => p.pos !== 'GK')].slice(0, 9).map((p) => p.id);
  fillTakers(s, t, true);
}
export function fillTakers(s: Save, t: Tactic, force = false) {
  const xi = t.xi.filter((x): x is number => x != null).map((i) => s.players[i]).filter(Boolean); if (!xi.length) return;
  const best = (f: (p: Player) => number) => xi.reduce((a, b) => (f(b) > f(a) ? b : a)).id, ok = (id: number | null) => id != null && t.xi.includes(id);
  if (force ? !ok(t.captain) : !ok(t.captain)) t.captain = best((p) => p.attrs.composure + (p.personality === 'leader' ? 25 : 0) + p.ovr * 0.4 + Math.min(12, p.history.length * 2));
  if (!ok(t.penalties)) t.penalties = best((p) => p.attrs.finishing + p.attrs.composure + p.attrs.setPieces * 0.6);
  if (!ok(t.freeKicks)) t.freeKicks = best((p) => p.attrs.setPieces * 1.4 + p.attrs.longShots * 0.6);
  if (!ok(t.cornersL)) t.cornersL = best((p) => p.attrs.crossing + p.attrs.setPieces);
  if (!ok(t.cornersR)) t.cornersR = best((p) => p.attrs.crossing + p.attrs.setPieces);
}
/** Problems that stop kick-off, in plain words. Empty = ready. */
export function lineupProblems(s: Save, t: Tactic): string[] {
  const out: string[] = []; const seen = new Set<number>();
  t.xi.forEach((id, i) => {
    const p = id != null ? s.players[id] : null;
    if (!p || p.clubId !== s.clubId || p.academy) { out.push(`No player at ${t.slots[i].pos}`); return; }
    if (seen.has(p.id)) out.push(`${p.last} is picked twice`); seen.add(p.id);
    if (p.injury) out.push(`${p.last} is injured`); else if (p.suspended > 0) out.push(`${p.last} is suspended`);
  });
  return out;
}
