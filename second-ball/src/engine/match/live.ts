// Live match simulation. No React, no DOM: 22 players and a ball stepped at 10 Hz on a 105 x 68 m pitch.
// Each half is 300 "play seconds"; the match clock runs 9x faster than play so a full game stays watchable.
import type { Attr, Club, Fixture, Goal, MatchEvent, MatchResult, Player, Save, Tactic, TeamMatchStats } from '../types';
import { WORDS } from './words';
import { effective, ratingAt } from '../ratings';
import { attendance, matchTactic, rollInjury, styleEdge } from '../quick';
import { ROLES, applyStyle, fillTakers, roleById, type Role } from '../tactics';
import { available } from '../ratings';
import { avg, chance, clamp, gauss, int, lerp, pick, rnd, weighted } from '../util';

export const DT = 0.1, LEN = 105, WID = 68, HALF_PLAY = 300, CLOCK = 9; // clock seconds per play second
const GOAL_W = 7.32, STAT_SCALE = 3.3; // compressed play: scale pass counts so they read like a full match
export type Phase = 'pre' | 'first' | 'half' | 'second' | 'et-break' | 'et1' | 'et2' | 'pens' | 'full';
export type RestartKind = 'kickoff' | 'throw' | 'goalkick' | 'corner' | 'freekick' | 'penalty';

export interface Agent {
  id: number; p: Player; team: 0 | 1; slot: number; x: number; y: number; px: number; py: number; vx: number; vy: number; tx: number; ty: number; face: number;
  mod: number; talk: number; stam: number; top: number; role: Role; stun: number; run: number; cool: number; on: boolean; from: number; to: number | null; yellow: boolean; red: boolean; hurt: boolean;
  rating: number; goals: number; assists: number; shots: number; passes: number; passOk: number; tackles: number; saves: number; sprint: boolean;
}
type Outcome = 'ok' | 'cut' | 'out' | 'offside' | 'goal' | 'save' | 'wide' | 'block' | 'post';
interface Flight { fx: number; fy: number; tx: number; ty: number; t: number; T: number; h: number; kind: 'pass' | 'through' | 'cross' | 'shot' | 'clear' | 'pen'; by: Agent; to: Agent | null; out: Outcome; cut: Agent | null; xg: number; big: boolean; shotKind: Goal['kind'] }
interface Dead { kind: RestartKind; team: 0 | 1; x: number; y: number; wait: number; taker: Agent | null }
export interface Pens { kicks: [boolean[], boolean[]]; turn: 0 | 1; timer: number; stage: 'walk' | 'kick' | 'after'; taker: Agent | null; order: [Agent[], Agent[]]; last: string; start: 0 | 1 }
export interface TeamState { club: Club; tactic: Tactic; subsLeft: number; bench: Player[]; dir: 1 | -1; stats: TeamMatchStats; passOk: number; poss: number; lastAi: number }
export type Shout = 'press' | 'calm' | 'wide' | 'narrow' | 'direct' | 'drop';

export class LiveMatch {
  rng: number; phase: Phase = 'pre'; t = 0; agents: Agent[] = []; teams: [TeamState, TeamState];
  ball = { x: LEN / 2, y: WID / 2, z: 0, px: LEN / 2, py: WID / 2, pz: 0 };
  holder: Agent | null = null; flight: Flight | null = null; dead: Dead | null = null; last: 0 | 1 = 0;
  score: [number, number] = [0, 0]; goals: Goal[] = []; events: MatchEvent[] = []; cards: MatchResult['cards'] = []; injuries: MatchResult['injuries'] = [];
  momentum: number[] = []; pens: Pens | null = null; added = 0; kick: 0 | 1 = 0; user: 0 | 1 | null; level: number; steps = 0;
  attention: { kind: 'injury' | 'red'; playerId: number } | null = null; lastGoal: { step: number; team: 0 | 1; playerId: number } | null = null; excite = 0;
  assistant = false; attendance: number; private think = 0; private lastPass: Agent | null = null; private lastPassStep = 0; private mom = 0; private momMin = -1; private edge: [number, number]; private phaseStart = 0;

  constructor(public s: Save, public fx: Fixture) {
    this.rng = (s.rng ^ Math.imul(fx.id, 0x9e3779b1)) | 0;
    const make = (id: number): TeamState => {
      const tactic = structuredClone(matchTactic(s, id)); fillTakers(s, tactic);
      const st: TeamMatchStats = { possession: 50, shots: 0, onTarget: 0, xg: 0, corners: 0, fouls: 0, passes: 0, passPct: 0, tackles: 0, saves: 0 };
      return { club: s.clubs[id], tactic, subsLeft: 5, bench: tactic.bench.map((i) => s.players[i]).filter((p) => p && available(p) && !tactic.xi.includes(p.id)), dir: 1, stats: st, passOk: 0, poss: 0, lastAi: 0 };
    };
    this.teams = [make(fx.home), make(fx.away)]; this.teams[1].dir = -1;
    this.user = fx.home === s.clubId ? 0 : fx.away === s.clubId ? 1 : null;
    for (const k of [0, 1] as const) this.teams[k].tactic.xi.forEach((id, i) => { const p = id != null ? s.players[id] : null; if (p) this.agents.push(this.agent(p, k, i, 0)); });
    this.level = avg(this.agents.map((a) => ratingAt(a.p.attrs, this.pos(a)) * a.mod)) || 60;
    const e = styleEdge(this.teams[0].tactic, this.teams[1].tactic) - styleEdge(this.teams[1].tactic, this.teams[0].tactic), adv = fx.neutral ? 0 : 1.1, diff = this.user == null ? 0 : [2, 0, -1.5, -3][s.settings.difficulty - 1];
    this.edge = [adv + e * 7 + (this.user === 0 ? diff : 0), -adv - e * 7 + (this.user === 1 ? diff : 0)];
    this.attendance = attendance({ ...s, rng: this.rng }, fx); this.place(0, true); for (const a of this.agents) { a.px = a.x; a.py = a.y; }
  }
  // ---- helpers ----
  private names = new Map<string, number>();
  /** Surname, with an initial when someone else in the match shares it. */
  label(p: Player) {
    if (!this.names.size) for (const x of [...this.agents.map((a) => a.p), ...this.teams[0].bench, ...this.teams[1].bench]) this.names.set(x.last, (this.names.get(x.last) ?? 0) + 1);
    return (this.names.get(p.last) ?? 0) > 1 ? `${p.first[0]}. ${p.last}` : p.last;
  }
  private agent(p: Player, team: 0 | 1, slot: number, min: number): Agent {
    const sl = this.teams[team].tactic.slots[slot], fitF = 0.8 + 0.2 * clamp(p.fitness / 90, 0, 1);
    return { id: p.id, p, team, slot, x: 52, y: team ? 70 : -2, px: 52, py: 34, vx: 0, vy: 0, tx: 52, ty: 34, face: 0, mod: effective(p, sl.pos, sl.role) / ratingAt(p.attrs, sl.pos) / fitF, talk: 0, stam: p.fitness, top: 5.1 + (p.attrs.pace / 100) * 3.5 + (p.traits.includes('afterburner') ? 0.35 : 0), role: roleById(sl.role), stun: 0, run: 0, cool: 0, on: true, from: min, to: null, yellow: false, red: false, hurt: false, rating: 6.4, goals: 0, assists: 0, shots: 0, passes: 0, passOk: 0, tackles: 0, saves: 0, sprint: false };
  }
  pos(a: Agent) { return this.teams[a.team].tactic.slots[a.slot].pos; }
  isGk(a: Agent) { return a.slot === 0; }
  private live(a: Agent) { return a.on && !a.red; }
  side(k: number) { return this.agents.filter((a) => a.team === k && this.live(a)); }
  gk(k: number) { return this.agents.find((a) => a.team === k && a.slot === 0 && this.live(a)) ?? null; }
  /** Attribute normalised so 70 = the level of this match; includes condition, home edge and talks. */
  n(a: Agent, k: Attr) { return 70 + (a.p.attrs[k] * a.mod * this.fit(a) * (a.hurt ? 0.7 : 1) - this.level) * 0.82 + this.edge[a.team] + a.talk; }
  private fit(a: Agent) { return 0.82 + 0.18 * clamp(a.stam / 88, 0, 1); }
  private has(a: Agent, t: string) { return a.p.traits.includes(t); }
  /** Attack-frame coordinates: x grows toward the opponent goal, y 0 = attacker's left. */
  fxOf(k: number, x: number) { return this.teams[k].dir === 1 ? x : LEN - x; }
  fyOf(k: number, y: number) { return this.teams[k].dir === 1 ? y : WID - y; }
  get minute() { return Math.max(1, Math.ceil(this.clock / 60)); }
  /** Match clock in seconds. */
  get clock() { const b = { pre: 0, first: 0, half: 2700, second: 2700, 'et-break': 5400, et1: 5400, et2: 6300, pens: 7200, full: 5400 }[this.phase]; return this.phase === 'half' || this.phase === 'pre' || this.phase === 'et-break' || this.phase === 'pens' ? b : this.phase === 'full' ? this.endClock : b + this.t * CLOCK; }
  private endClock = 5400;
  /** "45+2" style label. */
  get clockLabel() { const lim = { first: 45, second: 90, et1: 105, et2: 120 }[this.phase as string], m = Math.floor(this.clock / 60), sec = Math.floor(this.clock % 60); if (this.phase === 'half') return 'HT'; if (this.phase === 'full') return 'FT'; if (this.phase === 'pens') return 'PENS'; if (this.phase === 'et-break') return '90'; if (lim && m >= lim) return `${lim}+${m - lim + 1}`; return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`; }
  private evMin() { const lim = { first: 45, second: 90, et1: 105, et2: 120, half: 45 }[this.phase as string] ?? 120; return Math.min(this.minute, lim); }
  say(type: MatchEvent['type'], team: number | null, lines: readonly string[], a?: Agent | Player | null, b?: Agent | Player | null, extra = '') {
    const nm = (x?: Agent | Player | null) => (x ? this.label('p' in x ? x.p : x) : ''), T = team == null ? '' : this.teams[team].club.short, O = team == null ? '' : this.teams[1 - team].club.short;
    const text = (pick(this, lines) + extra).replace(/\{a\}/g, nm(a)).replace(/\{b\}/g, nm(b)).replace(/\{t\}/g, T).replace(/\{o\}/g, O);
    this.events.push({ min: this.evMin(), type, clubId: team == null ? null : this.teams[team].club.id, playerId: a?.id, otherId: b?.id, text });
  }
  // ---- phases ----
  /** Start the match, the second half, extra time... Does nothing while the ball is in play. */
  resume() {
    const go = (p: Phase, k: 0 | 1, swap: boolean) => { this.phase = p; this.t = 0; this.added = 0; if (swap) for (const t of this.teams) t.dir = -t.dir as 1 | -1; this.restart('kickoff', k, LEN / 2, WID / 2); this.place(k, true); };
    if (this.phase === 'pre') { this.kick = chance(this, 0.5) ? 0 : 1; go('first', this.kick, false); this.say('whistle', this.kick, WORDS.kickoff); }
    else if (this.phase === 'half') { for (const a of this.agents) a.stam = Math.min(100, a.stam + 5); go('second', (1 - this.kick) as 0 | 1, true); this.say('whistle', null, WORDS.second); }
    else if (this.phase === 'et-break') { for (const a of this.agents) a.stam = Math.min(100, a.stam + 4); for (const t of this.teams) t.subsLeft = Math.min(t.subsLeft + 1, t.bench.length); go('et1', this.kick, true); this.say('whistle', null, ['Extra time begins. Thirty more minutes.']); }
  }
  private endPeriod() {
    this.holder = null; this.flight = null; this.dead = null; const level = this.score[0] === this.score[1];
    if (this.phase === 'first') { this.say('whistle', null, WORDS.half); this.phase = 'half'; }
    else if (this.phase === 'second') { if (this.fx.knockout && level) { this.say('whistle', null, ['Nothing between them after ninety. Extra time it is.']); this.phase = 'et-break'; } else this.finish(5400); }
    else if (this.phase === 'et1') { this.phase = 'et2'; this.t = 0; this.added = 0; for (const t of this.teams) t.dir = -t.dir as 1 | -1; this.restart('kickoff', (1 - this.kick) as 0 | 1, LEN / 2, WID / 2); this.place(0, true); this.say('whistle', null, ['Straight round for the last fifteen.']); }
    else if (this.phase === 'et2') { if (level) this.startPens(); else this.finish(7200); }
  }
  private finish(c: number) { this.endClock = c; this.phase = 'full'; this.holder = null; this.flight = null; this.dead = null; this.say('whistle', null, WORDS.full); }

  // ---- main step ----
  step() {
    if (this.phase === 'pens') { this.stepPens(); return; }
    if (!['first', 'second', 'et1', 'et2'].includes(this.phase)) return;
    this.steps++; this.t += DT; this.excite *= 0.985;
    const b = this.ball; b.px = b.x; b.py = b.y; b.pz = b.z;
    const limit = (this.phase === 'first' || this.phase === 'second' ? HALF_PLAY : 100), over = this.t - limit;
    if (over > 0 && !this.added) this.added = this.phase === 'first' ? int(this, 1, 3) : this.phase === 'second' ? int(this, 2, 6) : 1;
    if (over > 0 && over * CLOCK > this.added * 60 - 30) { const danger = this.holder && this.fxOf(this.holder.team, this.holder.x) > 75, shot = this.flight || (this.dead && ['corner', 'penalty', 'freekick'].includes(this.dead.kind)); if ((!danger && !shot) || over * CLOCK > this.added * 60 + 60) { this.endPeriod(); return; } }
    if (this.steps % 2 === 0) this.targets();
    this.move();
    if (this.dead) this.stepDead(); else if (this.flight) this.stepFlight(); else if (this.holder) this.stepHolder(); else this.stepLoose();
    const own = this.holder?.team ?? this.flight?.by.team ?? this.dead?.team; if (own != null) this.teams[own].poss++;
    if (this.steps % 10 === 0) this.tick();
  }
  /** Run the same engine to the final whistle. The assistant handles the user's injuries and tired legs. */
  simulateToEnd() { this.assistant = true; let g = 0; while (this.phase !== 'full' && g++ < 60000) { if (this.phase === 'pre' || this.phase === 'half' || this.phase === 'et-break') this.resume(); this.step(); } this.attention = null; }

  private tick() {
    const m = this.minute, cur = this.ball, side = this.fxOf(0, cur.x) / LEN - 0.5; this.mom = this.mom * 0.9 + side * 0.12 * (this.holder ? (this.holder.team === 0 ? (side > 0 ? 1.6 : 0.5) : side < 0 ? 1.6 : 0.5) : 1);
    if (m !== this.momMin) { this.momMin = m; this.momentum.push(clamp(this.mom, -1, 1)); }
    const runners = [0, 0]; for (const a of this.agents) if (a.run > 0 && this.live(a)) runners[a.team]++;
    for (const a of this.agents) if (this.live(a)) {
      const work = (this.isGk(a) ? 0.012 : 0.058) * (1.42 - this.n0(a) / 170) * (0.6 + this.teams[a.team].tactic.press / 125) * (this.has(a, 'big-lungs') ? 0.78 : 1) * (a.sprint ? 1.35 : 0.9); a.stam = Math.max(8, a.stam - work * 1.35);
      if (!a.hurt && !this.isGk(a) && chance(this, 0.0000055 * (1 + Math.max(0, 72 - a.stam) * 0.09))) this.injure(a);
      if (a.run > 0) a.run -= 1; else if (this.holder?.team === a.team && a !== this.holder && runners[a.team] < 3 && chance(this, 0.13 + a.role.runs * 0.2 + (this.slotOf(a).duty === 'attack' ? 0.08 : 0))) { a.run = int(this, 1, 2); runners[a.team]++; }
    }
    if (this.steps % 60 === 0) for (const k of [0, 1] as const) if (k !== this.user || this.assistant) this.manage(k);
  }
  private n0(a: Agent) { return a.p.attrs.stamina; }
  slotOf(a: Agent) { return this.teams[a.team].tactic.slots[a.slot]; }

  // ---- shape and movement ----
  offsideLine(def: number) { // in the ATTACKER's frame: x of the second-last defender
    let a = 0, b = 0; for (const o of this.agents) if (o.team === def && this.live(o)) { const x = this.fxOf(1 - def, o.x); if (x > a) { b = a; a = x; } else if (x > b) b = x; } return Math.max(b, LEN / 2, this.fxOf(1 - def, this.ball.x));
  }
  private home(a: Agent, attacking: boolean): [number, number] {
    const T = this.teams[a.team].tactic, sl = this.slotOf(a), k = a.team, bx = this.fxOf(k, this.ball.x), by = this.fyOf(k, this.ball.y), f = clamp((sl.y - 18) / 66, -0.1, 1.05), men = T.mentality;
    const duty = sl.duty === 'attack' ? 1 : sl.duty === 'defend' ? -1 : 0, role = a.role;
    if (attacking) {
      const L = clamp(bx - 30 + (T.line - 50) * 0.14 + men * 2, 14, 62), F = clamp(Math.max(bx + 14, L + 38), 50, 97);
      let x = lerp(L, F, f) + role.push * 9 + duty * 3.5 + men * 1.5, y = 34 + (sl.x - 50) * 0.68 * (0.84 + T.width * 0.0032);
      y += (34 - y) * clamp(role.tuck, -0.6, 1) * (role.tuck > 0 ? 0.55 : 0.28); y += (by - y) * 0.1; if (sl.pos === 'CB') x = Math.min(x, 64);
      return [x, y];
    }
    const L = clamp(bx * 0.6 - 10 + (T.line - 50) * 0.15 + men * 1.5, 7, 52), D = 31 - (50 - T.width) * 0.04;
    let x = L + f * D + duty * 1.5, y = 34 + (sl.x - 50) * 0.68 * (0.66 + T.width * 0.0014); y += (by - y) * 0.24; if (sl.pos === 'ST') x = Math.max(x, L + 24); return [x, y];
  }
  private targets() {
    const own = this.holder?.team ?? (this.flight ? (this.flight.out === 'cut' && this.flight.cut ? this.flight.cut.team : this.flight.by.team) : this.dead?.team ?? this.last), b = this.ball, d = this.dead;
    if (d && (d.kind === 'corner' || d.kind === 'penalty' || d.kind === 'kickoff')) { this.setPiece(d); return; }
    const lines = [this.offsideLine(1), this.offsideLine(0)];
    for (const k of [0, 1] as const) {
      const att = own === k, me = this.side(k), T = this.teams[k].tactic, t = this.teams[k], opp = att ? [] : this.side(1 - k);
      for (const a of me) {
        a.sprint = false;
        if (this.isGk(a)) { const out = clamp((att ? this.fxOf(k, b.x) * 0.16 : this.fxOf(k, b.x) * 0.1) * (0.6 + a.role.push), 1.2, att ? 17 : 11), gx = t.dir === 1 ? 0 : LEN, ang = Math.atan2(b.y - 34, b.x - gx); a.tx = gx + Math.cos(ang) * out; a.ty = clamp(34 + Math.sin(ang) * out, 28, 40); continue; }
        let [x, y] = this.home(a, att);
        if (att) { const ln = lines[k]; if (a.run > 0 && this.fxOf(k, b.x) > 34) { x = ln + 5; y += (34 - y) * 0.18; a.sprint = true; } else x = Math.min(x, ln - 0.8); }
        a.tx = t.dir === 1 ? x : LEN - x; a.ty = t.dir === 1 ? y : WID - y;
      }
      if (!att && !d) { // press the ball, then pick up men near goal
        const hold = this.holder, bx = this.fxOf(k, b.x), aim = this.flight && !this.flight.by ? null : this.flight ? { x: this.flight.tx, y: this.flight.ty } : b;
        const lost = this.lostAgo < 25 && T.onLoss === 'counterpress' && this.last !== k, zone = bx < 38 || T.press + (lost ? 22 : 0) > 24 + (bx - 38) * 1.15, nP = (T.press > 68 && bx < 62) || (lost && T.press > 55) || bx < 26 + Math.max(0, 50 - T.line) * 0.35 ? 2 : 1;
        const near = me.filter((a) => !this.isGk(a) && a.stun <= 0).sort((p, q) => this.d2(p, aim!) - 14 * p.role.press - (this.d2(q, aim!) - 14 * q.role.press));
        if (hold || this.flight) near.slice(0, zone ? nP : 0).forEach((a, i) => { const gx = t.dir === 1 ? 0 : LEN, tt = Math.hypot(gx - aim!.x, 34 - aim!.y) || 1, off = i ? 3.2 : hold ? 0.7 : 0.2; a.tx = aim!.x + ((gx - aim!.x) / tt) * off; a.ty = aim!.y + ((34 - aim!.y) / tt) * off; a.sprint = true; });
        if (bx < 42) { const free = near.slice(zone ? nP : 0).filter((a) => this.slotOf(a).y < 62), thr = opp.filter((o) => o !== hold && !this.isGk(o) && this.fxOf(k, o.x) < 34).sort((p, q) => this.fxOf(k, p.x) - this.fxOf(k, q.x)); for (const o of thr) { let best: Agent | null = null, bd = 130; for (const a of free) { const q = this.d2(a, o); if (q < bd) { bd = q; best = a; } } if (!best) continue; free.splice(free.indexOf(best), 1); const w = 0.45 + clamp(this.n(best, 'marking') - 70, -12, 12) * 0.02, gx = t.dir === 1 ? 0 : LEN, tt = Math.hypot(gx - o.x, 34 - o.y) || 1; best.tx = lerp(best.tx, o.x + ((gx - o.x) / tt) * 1.5, w); best.ty = lerp(best.ty, o.y + ((34 - o.y) / tt) * 1.5, w); } }
      }
    }
    if (this.flight?.to && this.flight.out !== 'cut') { this.flight.to.tx = this.flight.tx; this.flight.to.ty = this.flight.ty; this.flight.to.sprint = true; }
    if (this.flight?.cut) { this.flight.cut.tx = this.flight.tx; this.flight.cut.ty = this.flight.ty; this.flight.cut.sprint = true; }
    if (!this.holder && !this.flight && !d) for (const k of [0, 1]) { const a = this.side(k).filter((x) => x.stun <= 0 && (!this.isGk(x) || this.dist(x, b) < 14)).sort((p, q) => this.d2(p, b) - this.d2(q, b))[0]; if (a) { a.tx = b.x + (b.x - a.x) * 0.5; a.ty = b.y + (b.y - a.y) * 0.5; a.sprint = true; } }
    if (d?.taker) { d.taker.tx = d.x; d.taker.ty = d.y; d.taker.sprint = true; }
  }
  private d2(a: { x: number; y: number }, b: { x: number; y: number }) { return (a.x - b.x) ** 2 + (a.y - b.y) ** 2; }
  private dist(a: { x: number; y: number }, b: { x: number; y: number }) { return Math.sqrt(this.d2(a, b)); }
  private lostAgo = 99;
  private move() {
    this.lostAgo++;
    for (const a of this.agents) {
      a.px = a.x; a.py = a.y; if (!this.live(a)) continue; if (a.stun > 0) a.stun -= DT; if (a.cool > 0) a.cool -= DT;
      const dx = a.tx - a.x, dy = a.ty - a.y, dd = Math.hypot(dx, dy); let v = a.top * (0.88 + 0.12 * clamp(a.stam / 80, 0, 1)) * (a.sprint ? 1 : dd > 9 ? 0.92 : 0.68) * (a.hurt ? 0.5 : 1) * (a.stun > 0 ? 0.25 : 1) * (this.holder === a ? 0.86 : 1); if (this.dead && !['throw', 'goalkick'].includes(this.dead.kind)) v *= 1.5;
      v = Math.min(v, dd / 0.35); const wx = dd > 0.05 ? (dx / dd) * v : 0, wy = dd > 0.05 ? (dy / dd) * v : 0, ac = 0.28 + a.p.attrs.agility / 500; a.vx += (wx - a.vx) * ac; a.vy += (wy - a.vy) * ac; a.x = clamp(a.x + a.vx * DT, -2, LEN + 2); a.y = clamp(a.y + a.vy * DT, -2, WID + 2);
      const sp = Math.hypot(a.vx, a.vy), look = sp > 1.2 ? Math.atan2(a.vy, a.vx) : Math.atan2(this.ball.y - a.y, this.ball.x - a.x); let df = look - a.face; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI; a.face += df * 0.3;
    }
    for (let i = 0; i < this.agents.length; i++) for (let j = i + 1; j < this.agents.length; j++) { const a = this.agents[i], b = this.agents[j]; if (!this.live(a) || !this.live(b)) continue; const dx = b.x - a.x, dy = b.y - a.y, q = dx * dx + dy * dy; if (q < 1.7 && q > 1e-6) { const e = Math.sqrt(q), m = (1.3 - e) * 0.25; a.x -= (dx / e) * m; a.y -= (dy / e) * m; b.x += (dx / e) * m; b.y += (dy / e) * m; } }
  }

  // ---- on the ball ----
  private value(x: number, y: number) { const d = Math.hypot(LEN - x, 34 - y); return 0.012 + 0.34 * Math.exp(-d / 15) + (x / LEN) * 0.055; }
  private pressure(a: Agent) { let m = 99; for (const o of this.agents) if (o.team !== a.team && this.live(o) && o.stun <= 0) m = Math.min(m, this.d2(a, o)); return Math.sqrt(m); }
  private take(a: Agent) { if (this.last !== a.team) this.lostAgo = 0; this.last = a.team; this.holder = a; this.flight = null; const T = this.teams[a.team].tactic; this.think = clamp(0.62 - (T.tempo - 50) * 0.006 + (70 - this.n(a, 'firstTouch')) * 0.008 + Math.max(0, T.tempo - 62) * 0.003 + rnd(this) * 0.4, 0.15, 1.3); this.ball.z = 0; }
  private stepHolder() {
    const h = this.holder!, b = this.ball, k = h.team, dir = this.teams[k].dir, fx = this.fxOf(k, h.x), near = this.pressure(h); this.think -= DT;
    // carry: toward goal, leaning away from the nearest opponent
    if (!this.isGk(h)) {
      let gx = dir, gy = (34 - h.y) * (fx > 72 ? 0.03 : 0.006); const wide = Math.abs(this.slotOf(h).x - 50) > 30 && h.role.tuck <= 0; if (wide && fx < 88) gy = (h.y - 34) * 0.004;
      for (const o of this.agents) if (o.team !== k && this.live(o)) { const q = this.dist(h, o); if (q < 7) { gx += ((h.x - o.x) / q) * (7 - q) * 0.09; gy += ((h.y - o.y) / q) * (7 - q) * 0.16; } }
      const m = Math.hypot(gx, gy) || 1; h.tx = clamp(h.x + (gx / m) * 6, 1, LEN - 1); h.ty = clamp(h.y + (gy / m) * 6, 1.5, WID - 1.5); h.sprint = true;
    }
    b.x = h.x + Math.cos(h.face) * 0.9; b.y = h.y + Math.sin(h.face) * 0.9; b.z = 0;
    for (const o of this.agents) if (o.team !== k && this.live(o) && o.stun <= 0 && o.cool <= 0 && this.d2(o, h) < 2.7) { if (this.isGk(h)) continue; if (this.duel(h, o)) return; }
    if (this.think <= 0 || (near < 2.4 && this.think < 0.35)) this.decide(h, near);
  }
  /** Returns true when play has changed hands or stopped. */
  private duel(h: Agent, o: Agent) {
    o.cool = 1.9; const inBox = this.inBox(h.team, h.x, h.y), str = (this.n(o, 'strength') - this.n(h, 'strength')) * 0.004 + (this.has(o, 'brick-wall') ? 0.05 : 0) - (this.has(h, 'brick-wall') ? 0.04 : 0) - (this.has(h, 'chalk-boots') && Math.abs(h.y - 34) > 18 ? 0.07 : 0);
    const oT = this.teams[o.team].tactic, tired = Math.max(0, 70 - o.stam) * 0.003, rush = this.fxOf(o.team, o.x) > 45 ? Math.max(0, oT.press - 58) * 0.0065 : this.fxOf(o.team, o.x) < 32 ? -Math.max(0, 48 - oT.line) * 0.004 : 0; // a team that chases everything arrives off balance
    const win = clamp(0.29 + (this.n(o, 'tackling') - this.n(h, 'dribbling')) * 0.009 + (this.n(o, 'positioning') - this.n(h, 'agility')) * 0.003 + str - rush - tired, 0.1, 0.76), foul = 0.088 * (this.has(o, 'clean-tackler') ? 0.45 : 1) * (o.p.personality === 'temperamental' ? 1.4 : 1) * (inBox ? 0.1 : 1) * (1.1 - (this.n(o, 'tackling') - 70) * 0.01);
    const r = rnd(this);
    if (r < foul) { this.foul(o, h, inBox); return true; }
    if (r < foul + win * (1 - foul)) { o.tackles++; this.teams[o.team].stats.tackles++; o.rating += 0.07; h.rating -= 0.045; h.stun = 0.5; this.lastPass = null; if (chance(this, 0.72)) this.take(o); else { this.holder = null; this.ball.x += gauss(this, 0, 2); this.ball.y += gauss(this, 0, 2); } return true; }
    o.stun = 0.75; h.rating += 0.03; return false;
  }
  private inBox(k: number, x: number, y: number) { return this.fxOf(k, x) > LEN - 16.5 && Math.abs(y - 34) < 20.16; }
  xgAt(k: number, x: number, y: number) { const dx = Math.max(0.6, LEN - this.fxOf(k, x)), dy = y - 34, ang = Math.atan2(GOAL_W * dx, dx * dx + dy * dy - (GOAL_W / 2) ** 2), th = ang < 0 ? ang + Math.PI : ang; return -0.87 - 0.108 * Math.hypot(dx, dy) + 1.34 * th; }
  private laneRisk(from: Agent, tx: number, ty: number, speed: number, air: boolean) {
    const dx = tx - from.x, dy = ty - from.y, L2 = dx * dx + dy * dy, L = Math.sqrt(L2); let safe = 1, cut: Agent | null = null, worst = 0;
    for (const o of this.agents) { if (o.team === from.team || !this.live(o) || o.stun > 0) continue; const u = clamp(((o.x - from.x) * dx + (o.y - from.y) * dy) / L2, 0, 1); if (u < 0.08 || (air && u < 0.72)) continue; const dp = Math.hypot(o.x - from.x - dx * u, o.y - from.y - dy * u), reach = 0.9 + ((u * L) / speed) * 2.1 + (this.has(o, 'reads-it') ? 0.5 : 0), r = clamp((reach - dp) / (reach + 0.8), 0, 1) * (0.5 + (this.n(o, 'positioning') - 70) * 0.012); if (r > worst) { worst = r; cut = o; } safe *= 1 - Math.max(0, r); }
    return { safe, cut };
  }
  private decide(h: Agent, near: number) {
    const k = h.team, T = this.teams[k].tactic, fx = this.fxOf(k, h.x), men = T.mentality, pr = near < 2.5 ? 1 : near < 4.5 ? 0.45 : 0, head = clamp((this.n(h, 'vision') + this.n(h, 'composure')) / 2 - 70, -20, 20), counter = T.onWin === 'counter' && this.lostAgo < 35;
    this.think = clamp(0.42 - (T.tempo - 50) * 0.003 + rnd(this) * 0.35, 0.15, 0.9);
    const loss = this.value(LEN - fx, this.fyOf(k, h.y)) * (1.05 - men * 0.12), noise = () => gauss(this, 0, 0.013 * (1 - head * 0.02));
    let best = { s: -9, f: () => {} };
    const opt = (s: number, f: () => void) => { if (s > best.s) best = { s, f }; };
    // shoot
    const dG = Math.hypot(LEN - fx, 34 - h.y);
    if (dG < 31) { const lg = this.xgAt(k, h.x, h.y) - pr * 0.45, p = 1 / (1 + Math.exp(-lg)), far = dG > 19 ? (this.n(h, 'longShots') - 70) * 0.0006 + (this.has(h, 'thirty-yarder') ? 0.02 : 0) + (T.onWin === 'keep' ? -0.004 : 0.004) : (this.n(h, 'finishing') - 70) * 0.0012; opt(p * 1.5 + (dG < 19 ? 0.105 : 0.078) + far + noise() * 1.4, () => this.shoot(h, 'open')); }
    // pass
    const line = this.offsideLine(1 - k);
    for (const m of this.agents) {
      if (m.team !== k || m === h || !this.live(m)) continue; const d = this.dist(h, m); if (d < 4 || d > 52) continue; const mfx = this.fxOf(k, m.x); if (this.isGk(m) && (fx > 50 || pr < 0.4)) continue;
      const long = d > 24, sp = long ? 21 : 16.5, lead = d / sp, tx = clamp(m.x + m.vx * lead * 0.8, 1, LEN - 1), ty = clamp(m.y + m.vy * lead * 0.8, 1, WID - 1), { safe, cut } = this.laneRisk(h, tx, ty, sp, long), sk = long ? this.n(h, 'longPass') + (this.has(h, 'switch-play') ? 5 : 0) : this.n(h, 'shortPass') + (this.has(h, 'metronome') ? 4 : 0);
      const p = clamp((long ? 0.98 - d * 0.0065 : 0.985 - d * 0.0025) + (sk - 70) * 0.0045 - pr * 0.05, 0.3, 0.99) * safe, tfx = this.fxOf(k, tx), space = clamp(this.pressure(m), 0, 9) * 0.0035;
      const gain = this.value(tfx, this.fyOf(k, ty)), fwd = (tfx - fx) * 0.00065 * (0.5 + T.directness / 65 + (counter ? 0.6 : 0)), style = T.buildUp === 'short' && fx < 45 ? (long ? -0.02 : 0.012) : T.buildUp === 'long' && fx < 45 ? (long ? 0.03 : -0.006) : long ? (T.directness - 60) * 0.0004 : 0;
      const pm = ['playmaker', 'deep-playmaker'].includes(m.role.id) ? 0.006 : 0; opt(p * (gain + space) + fwd * p - (1 - p) * (loss + 0.035) + style + pm + noise(), () => this.pass(h, m, tx, ty, p, sp, long ? 5 + d * 0.06 : 0.2, 'pass', cut));
      // through ball
      if (m.run > 0 && mfx > line - 6 && mfx < line + 2.5 && fx > 34 && tfx < 96 && d < 40) { const ahead = 9 + rnd(this) * 6, qx = clamp(mfx + ahead, 0, 99), rx = this.teams[k].dir === 1 ? qx : LEN - qx, ry = m.y + (34 - m.y) * 0.25, r2 = this.laneRisk(h, rx, ry, 19, false), pt = clamp(0.44 + (this.n(h, 'vision') - 70) * 0.009 + (this.n(m, 'pace') - 70) * 0.007 + (this.has(h, 'lockpicker') ? 0.08 : 0) + (this.has(m, 'afterburner') ? 0.05 : 0) - pr * 0.08 + Math.max(0, this.teams[1 - k].tactic.line - 55) * 0.005 + Math.max(0, this.teams[1 - k].tactic.press - 65) * 0.004 + this.exposed((1 - k) as 0 | 1), 0.12, 0.85) * (0.45 + 0.55 * r2.safe); opt(pt * this.value(qx, this.fyOf(k, ry)) * 1.2 + fwd * 0.5 - (1 - pt) * (loss + 0.01) + (counter ? 0.02 : 0) + noise(), () => this.pass(h, m, rx, ry, pt, 18, 0.3, 'through', r2.cut)); }
    }
    // cross
    const wide = Math.abs(h.y - 34) > 14; if (wide && fx > 76) { const box = this.side(k).filter((m) => m !== h && this.inBox(k, m.x, m.y)); if (box.length) opt(0.125 + box.length * 0.016 + (this.n(h, 'crossing') - 70) * 0.0012 + (T.width - 50) * 0.0004 + (this.has(h, 'whipped-ball') ? 0.02 : 0) + noise(), () => this.cross(h, box)); }
    // carry on
    const ahead = this.value(Math.min(LEN - 2, fx + 6), this.fyOf(k, h.y)); if (!this.isGk(h)) opt((pr > 0.9 ? 0.4 : pr > 0 ? 0.72 : 0.97) * ahead + (this.n(h, 'dribbling') - 70) * 0.0012 - (pr > 0.9 ? loss * 0.6 : 0) + noise(), () => {});
    if (fx < 24 && pr > 0.4) opt(0.012 + (T.buildUp === 'long' ? 0.02 : 0) + noise(), () => this.clear(h));
    if (best.s === -9) this.clear(h); else best.f();
  }
  private fly(f: Omit<Flight, 'fx' | 'fy' | 't'>) { this.flight = { ...f, fx: this.ball.x, fy: this.ball.y, t: 0 }; this.holder = null; }
  private pass(h: Agent, m: Agent, x: number, y: number, p: number, sp: number, h0: number, kind: 'pass' | 'through', cut: Agent | null) {
    const k = h.team, S = this.teams[k]; h.passes++; S.stats.passes++; const off = kind === 'through' || this.fxOf(k, m.x) > 60 ? this.fxOf(k, m.x) > this.offsideLine(1 - k) + 0.6 : false;
    let out: Outcome = 'ok'; if (off && chance(this, 0.75)) out = 'offside'; else if (!chance(this, p)) out = cut && chance(this, 0.8) ? 'cut' : 'out';
    let tx = x, ty = y; if (out === 'cut' && cut) { const u = clamp(((cut.x - h.x) * (x - h.x) + (cut.y - h.y) * (y - h.y)) / (this.d2(h, { x, y }) || 1), 0.15, 1); tx = lerp(h.x + (x - h.x) * u, cut.x, 0.4); ty = lerp(h.y + (y - h.y) * u, cut.y, 0.4); } else if (out === 'out') { const j = kind === 'through' ? 7 : 5; tx += gauss(this, this.teams[k].dir * 4, j); ty += gauss(this, 0, j); }
    const d = Math.hypot(tx - this.ball.x, ty - this.ball.y); this.lastPass = h; this.lastPassStep = this.steps; this.fly({ tx, ty, T: Math.max(0.25, d / sp), h: h0, kind, by: h, to: m, out, cut: out === 'cut' ? cut : null, xg: 0, big: false, shotKind: 'open' });
  }
  private clear(h: Agent) { const dir = this.teams[h.team].dir, x = clamp(h.x + dir * (32 + rnd(this) * 18), 4, LEN - 4), y = clamp(h.y + gauss(this, 0, 16), -3, WID + 3); this.lastPass = null; this.fly({ tx: x, ty: y, T: 2.1, h: 9, kind: 'clear', by: h, to: null, out: 'out', cut: null, xg: 0, big: false, shotKind: 'open' }); }
  private cross(h: Agent, box: Agent[], set = false) {
    const k = h.team, m = weighted(this, box, (a) => Math.pow(Math.max(20, this.n(a, 'heading')), 3) * (this.has(a, 'back-post') ? 1.6 : 1)), S = this.teams[k]; h.passes++; S.stats.passes++; const D = this.side(1 - k).filter((o) => !this.isGk(o)).sort((a, b) => this.d2(a, m) - this.d2(b, m))[0], gk = this.gk(1 - k);
    const claim = gk ? clamp(0.13 + (this.n(gk, 'command') - 70) * 0.006 + (this.has(gk, 'boss-of-box') ? 0.09 : 0), 0.04, 0.4) : 0, sk = this.n(h, set ? 'setPieces' : 'crossing') + (this.has(h, 'whipped-ball') ? 5 : 0), duel = clamp(0.4 + (sk - 70) * 0.006 + (D ? (this.n(m, 'heading') + this.n(m, 'jumping') * 0.5 - this.n(D, 'heading') - this.n(D, 'jumping') * 0.5) * 0.007 : 0.3), 0.12, 0.75) * (set ? 0.85 : 0.95);
    const r = rnd(this), out: Outcome = r < claim ? 'cut' : r < claim + (1 - claim) * duel ? 'ok' : 'cut', cut = r < claim ? gk : D ?? gk, dir = S.dir, tx = clamp(m.x + dir * 1, 1, LEN - 1), ty = lerp(m.y, 34, 0.15);
    this.lastPass = h; this.lastPassStep = this.steps; this.fly({ tx, ty, T: clamp(this.dist(h, m) / 19, 0.6, 1.9), h: 4.5, kind: 'cross', by: h, to: m, out, cut: out === 'cut' ? cut : null, xg: 0, big: false, shotKind: 'header' });
  }
  private shoot(h: Agent, kind: Goal['kind']) {
    const k = h.team, S = this.teams[k], gk = this.gk(1 - k), dir = S.dir, d = Math.hypot(LEN - this.fxOf(k, h.x), 34 - h.y), near = this.pressure(h); if (kind === 'open' && d > 20) kind = 'long';
    const clean = near > 3.2 && d < 17 && kind === 'open', lg = kind === 'penalty' ? 1.22 : kind === 'freekick' ? -2.75 : this.xgAt(k, h.x, h.y) + (kind === 'header' ? -0.3 : 0) - (near < 1.8 ? 0.45 : 0) + (clean ? 0.55 : 0), xg = 1 / (1 + Math.exp(-lg));
    const sk = kind === 'header' ? this.n(h, 'heading') + (this.has(h, 'back-post') ? 4 : 0) : kind === 'long' ? this.n(h, 'longShots') + (this.has(h, 'thirty-yarder') ? 7 : 0) : kind === 'penalty' ? (this.n(h, 'finishing') + this.n(h, 'composure') + this.n(h, 'setPieces')) / 3 + (this.has(h, 'dead-ball') ? 5 : 0) : kind === 'freekick' ? this.n(h, 'setPieces') + (this.has(h, 'dead-ball') ? 9 : 0) : this.n(h, 'finishing') * 0.75 + this.n(h, 'composure') * 0.25 + (this.has(h, 'cold-finisher') && clean ? 7 : 0);
    const g = gk ? this.n(gk, 'reflexes') * 0.6 + this.n(gk, 'handling') * 0.2 + this.n(gk, 'positioning') * 0.2 + (this.has(gk, 'cat') && d < 12 ? 5 : 0) : 20, pg = 1 / (1 + Math.exp(-(lg + (sk - 70) * 0.03 - (g - 70) * 0.027 - 0.02)));
    S.stats.shots++; h.shots++; S.stats.xg += xg; this.excite = Math.max(this.excite, 0.45 + xg); this.mom += (k ? -1 : 1) * (0.12 + xg * 0.5);
    let out: Outcome, cut: Agent | null = null; const lane = kind === 'penalty' ? null : this.agents.filter((o) => o.team !== k && this.live(o) && !this.isGk(o) && (o.x - h.x) * dir > 0 && Math.abs(o.y - lerp(h.y, 34, clamp(((o.x - h.x) * dir) / Math.max(1, LEN - this.fxOf(k, h.x)), 0, 1))) < 1.5).sort((a, b) => this.d2(a, h) - this.d2(b, h))[0];
    if (chance(this, pg)) out = 'goal'; else if (lane && chance(this, 0.42 + Math.max(0, 48 - this.teams[1 - k].tactic.line) * 0.006)) { out = 'block'; cut = lane; } else { const r = rnd(this), on = clamp(0.36 + (sk - 70) * 0.006 + (kind === 'penalty' ? 0.3 : 0), 0.15, 0.8); out = r < on ? 'save' : r < on + 0.03 ? 'post' : 'wide'; }
    const gx = dir === 1 ? LEN : 0, ty = out === 'goal' ? 34 + (chance(this, 0.5) ? 1 : -1) * (1 + rnd(this) * 2.3) : out === 'save' ? 34 + gauss(this, 0, 1.6) : out === 'post' ? 34 + (chance(this, 0.5) ? 3.66 : -3.66) : 34 + (chance(this, 0.5) ? 1 : -1) * (4.6 + rnd(this) * 5);
    const X = cut ? cut.x : out === 'save' && gk ? gx - dir * 1.2 : out === 'wide' ? gx + dir * 2 : gx, Y = cut ? cut.y : ty; if (gk && (out === 'save' || (out === 'goal' && kind !== 'penalty'))) { gk.ty = out === 'save' ? ty : lerp(34, ty, 0.5); gk.sprint = true; }
    this.fly({ tx: X, ty: Y, T: Math.max(0.18, Math.hypot(X - h.x, Y - h.y) / (kind === 'header' ? 17 : 27)), h: out === 'wide' ? 2.6 : kind === 'freekick' ? 2.4 : 0.8, kind: kind === 'penalty' ? 'pen' : 'shot', by: h, to: null, out, cut, xg, big: xg > 0.28, shotKind: kind });
  }
  private stepFlight() {
    const f = this.flight!, b = this.ball; f.t += DT; const u = clamp(f.t / f.T, 0, 1), e = f.kind === 'shot' || f.kind === 'pen' ? u : 1 - (1 - u) ** 1.25; b.x = lerp(f.fx, f.tx, e); b.y = lerp(f.fy, f.ty, e); b.z = 4 * f.h * u * (1 - u) + (f.kind === 'shot' && f.out === 'goal' ? u * 0.8 : 0);
    if (u >= 1) { this.flight = null; if (f.kind === 'shot' || f.kind === 'pen') this.shotEnds(f); else this.passEnds(f); }
  }
  private completed(f: Flight, to: Agent) { const h = f.by, S = this.teams[h.team]; h.passOk++; S.passOk++; h.rating += 0.007 + (f.kind === 'through' ? 0.07 : 0); this.take(to); }
  private passEnds(f: Flight) {
    const h = f.by, k = h.team, b = this.ball;
    if (f.out === 'offside' && f.to) { this.say('foul', k, WORDS.offside, f.to); this.restart('freekick', (1 - k) as 0 | 1, f.to.x, f.to.y); return; }
    if (f.kind === 'cross') { if (f.out === 'ok' && f.to && this.live(f.to)) { h.passOk++; this.teams[k].passOk++; h.rating += 0.04; f.to.x = lerp(f.to.x, f.tx, 0.7); f.to.y = lerp(f.to.y, f.ty, 0.7); this.last = k; this.shoot(f.to, 'header'); return; } const c = f.cut; if (c && this.live(c)) { if (this.isGk(c)) { c.rating += 0.06; this.take(c); this.think = 1.1; return; } c.rating += 0.05; if (chance(this, 0.34)) { this.restart('corner', k, 0, 0); return; } if (chance(this, 0.5)) { this.ball.x += (this.teams[c.team].dir) * (8 + rnd(this) * 9); this.ball.y += gauss(this, 0, 8); this.holder = null; this.last = k; return; } this.take(c); this.clear(c); return; } }
    if (f.out === 'cut' && f.cut && this.live(f.cut)) { h.rating -= 0.025; f.cut.rating += 0.05; f.cut.x = lerp(f.cut.x, b.x, 0.6); f.cut.y = lerp(f.cut.y, b.y, 0.6); this.lastPass = null; this.take(f.cut); return; }
    if (b.x < 0 || b.x > LEN || b.y < 0 || b.y > WID) { this.ballOut(k); return; }
    if (f.out === 'ok' && f.to && this.live(f.to)) { if (this.dist(f.to, b) < 3.4) { if (f.kind === 'through') { this.excite = Math.max(this.excite, 0.4); if (chance(this, 0.5)) this.say('chance', k, WORDS.through, f.to, h); } this.completed(f, f.to); return; } if (this.d2(f.to, b) < 90) { this.holder = null; this.last = k; f.to.sprint = true; return; } }
    this.holder = null; if (f.out === 'out') h.rating -= 0.02;
  }
  private stepLoose() {
    const b = this.ball; b.z = Math.max(0, b.z - 0.6); if (b.x < 0 || b.x > LEN || b.y < 0 || b.y > WID) { this.ballOut(this.last); return; } let best: Agent | null = null, bd = 1e9;
    for (const a of this.agents) if (this.live(a) && a.stun <= 0) { const q = this.dist(a, b) / a.top; if (q < bd) { bd = q; best = a; } }
    if (best && this.dist(best, b) < 1.7) { const pas = this.lastPass; if (pas && best.team === pas.team && this.steps - this.lastPassStep < 40 && best !== pas) { pas.passOk++; this.teams[pas.team].passOk++; } this.take(best); }
  }
  private ballOut(k: 0 | 1) { // k = team that touched it last
    const b = this.ball, o = (1 - k) as 0 | 1; if (b.y <= 0 || b.y >= WID) { this.restart('throw', o, clamp(b.x, 1, LEN - 1), b.y <= 0 ? 0 : WID); return; } const own = this.fxOf(k, b.x) <= 0; if (own) this.restart('corner', o, 0, 0); else this.restart('goalkick', o, 0, 0);
  }
  private shotEnds(f: Flight) {
    const h = f.by, k = h.team, o = (1 - k) as 0 | 1, gk = this.gk(o), S = this.teams[k], O = this.teams[o], pen = f.kind === 'pen';
    if (f.out === 'goal') { S.stats.onTarget++; const as = !pen && f.shotKind !== 'freekick' && this.lastPass && this.lastPass.team === k && this.lastPass !== h && this.steps - this.lastPassStep < 90 ? this.lastPass : null; this.goal(k, h, as, f.shotKind); return; }
    if (this.lastPass && this.lastPass.team === k && this.lastPass !== h && this.steps - this.lastPassStep < 60) this.lastPass.rating += 0.09;
    if (f.out === 'save' && gk) {
      S.stats.onTarget++; O.stats.saves++; gk.saves++; gk.rating += 0.1 + f.xg * 0.9 + (pen ? 0.5 : 0); h.rating += 0.02; if (f.big) h.rating -= 0.12; this.say(pen ? 'save' : 'save', o, pen ? [WORDS.penMiss[1]] : WORDS.save, h, gk); const last = this.events[this.events.length - 1]; last.playerId = gk.id; last.otherId = h.id;
      const r = rnd(this), hold = clamp(0.5 + (this.n(gk, 'handling') - 70) * 0.01, 0.25, 0.8); if (r < hold) { this.take(gk); this.think = 1.2; } else if (r < hold + (1 - hold) * 0.6) this.restart('corner', k, 0, 0); else { this.holder = null; this.last = o; this.ball.x -= S.dir * (4 + rnd(this) * 6); this.ball.y += gauss(this, 0, 5); this.ball.z = 0; } return;
    }
    if (f.out === 'block' && f.cut) { f.cut.rating += 0.08; if (f.xg > 0.09) this.say('shot', k, WORDS.block, h, f.cut); if (chance(this, 0.48)) this.restart('corner', k, 0, 0); else { this.holder = null; this.last = o; this.ball.x += gauss(this, 0, 4); this.ball.y += gauss(this, 0, 4); } return; }
    if (f.out === 'post') { this.say('chance', k, WORDS.post, h); this.excite = 1; this.holder = null; this.last = k; this.ball.x -= S.dir * (5 + rnd(this) * 6); return; }
    h.rating -= f.big ? 0.15 : 0.02; this.say(f.big ? 'chance' : 'shot', k, pen ? [WORDS.penMiss[0]] : f.big ? WORDS.bigMiss : WORDS.wide, h); this.restart('goalkick', o, 0, 0);
  }
  private goal(k: 0 | 1, h: Agent, as: Agent | null, kind: Goal['kind']) {
    let own = false; if (kind !== 'penalty' && kind !== 'freekick' && chance(this, 0.022)) { const D = this.side(1 - k).filter((a) => !this.isGk(a)).sort((a, b) => this.d2(a, this.ball) - this.d2(b, this.ball))[0]; if (D) { own = true; D.rating -= 0.9; h.shots--; this.teams[k].stats.shots--; this.goals.push({ min: this.evMin(), clubId: this.teams[k].club.id, playerId: D.id, assistId: null, kind: 'own' }); this.score[k]++; this.say('goal', k, WORDS.own, D); this.lastGoal = { step: this.steps, team: k, playerId: D.id }; } }
    if (!own) { h.goals++; h.rating += 0.95; if (as) { as.assists++; as.rating += 0.55; } this.score[k]++; this.goals.push({ min: this.evMin(), clubId: this.teams[k].club.id, playerId: h.id, assistId: as?.id ?? null, kind }); this.say('goal', k, kind === 'header' ? WORDS.goalHeader : kind === 'long' ? WORDS.goalLong : kind === 'penalty' ? WORDS.goalPen : kind === 'freekick' ? WORDS.goalFk : WORDS.goalOpen, h, as, as ? pick(this, WORDS.assist) : ''); this.lastGoal = { step: this.steps, team: k, playerId: h.id }; }
    for (const a of this.side(k)) a.rating += 0.05; for (const a of this.side(1 - k)) a.rating -= this.slotOf(a).y < 32 ? 0.15 : 0.05; this.excite = 1.5; this.mom += k ? -0.8 : 0.8; this.restart('kickoff', (1 - k) as 0 | 1, LEN / 2, WID / 2);
  }
  private foul(o: Agent, h: Agent, box: boolean) {
    const k = h.team, S = this.teams[o.team]; S.stats.fouls++; o.rating -= 0.06; const r = rnd(this), hot = (o.p.personality === 'temperamental' ? 1.3 : 1) * (this.fxOf(k, h.x) > 60 ? 1.15 : 0.9);
    if (box) { this.say('foul', k, WORDS.pen, o, h); o.rating -= 0.5; } else if (chance(this, 0.35)) this.say('foul', o.team, WORDS.foul, o, h);
    if (r < 0.003 * hot) this.sendOff(o, false); else if (r < 0.16 * hot * (o.yellow ? 0.22 : 1)) { this.cards.push({ playerId: o.id, red: false, min: this.evMin() }); o.rating -= 0.2; if (o.yellow) this.sendOff(o, true); else { o.yellow = true; this.say('yellow', o.team, WORDS.yellow, o); } }
    if (!h.hurt && chance(this, 0.004 * (1.25 - h.p.attrs.strength / 300))) this.injure(h);
    this.restart(box ? 'penalty' : 'freekick', k, h.x, h.y);
  }
  private sendOff(o: Agent, second: boolean) {
    if (second) this.cards.pop(); this.cards.push({ playerId: o.id, red: true, min: this.evMin() }); o.red = true; o.to = this.minute; o.rating -= 1.4; this.say('red', o.team, second ? WORDS.second_yellow : WORDS.red, o); if (this.holder === o) this.holder = null; if (o.team === this.user) this.attention = { kind: 'red', playerId: o.id };
    if (o.slot === 0) { const b = this.teams[o.team].bench.find((p) => p.pos === 'GK'), off = this.side(o.team).filter((a) => a.slot !== 0).sort((a, c) => c.slot - a.slot)[0]; if (off) { if (b && this.teams[o.team].subsLeft > 0) { this.sub(o.team, off.id, b.id); const n = this.agents.find((a) => a.id === b.id && a.on)!; this.reslot(n, 0); } else this.reslot(off, 0); } }
  }
  private reslot(a: Agent, slot: number) { const T = this.teams[a.team].tactic; T.xi[a.slot] = null; a.slot = slot; T.xi[slot] = a.id; const sl = T.slots[slot]; a.mod = effective(a.p, sl.pos, sl.role) / ratingAt(a.p.attrs, sl.pos) / (0.8 + 0.2 * clamp(a.p.fitness / 90, 0, 1)); a.role = roleById(sl.role); }
  private injure(a: Agent) { a.hurt = true; const inj = rollInjury({ ...this.s, rng: (this.rng = (this.rng + 77) | 0) } as Save, a.p.clubId ?? this.teams[a.team].club.id); this.injuries.push({ playerId: a.id, ...inj }); this.say('injury', a.team, WORDS.injury, a, { ...a.p, last: inj.name }); if (a.team === this.user && !this.assistant) this.attention = { kind: 'injury', playerId: a.id }; else { const T = this.teams[a.team]; if (T.subsLeft > 0) { const on = this.bestSub(a.team, a); if (on) this.sub(a.team, a.id, on.id); } } }

  // ---- restarts ----
  private restart(kind: RestartKind, team: 0 | 1, x: number, y: number) {
    this.holder = null; this.flight = null; const T = this.teams[team], dir = T.dir, gx = dir === 1 ? LEN : 0, ox = LEN - gx, tac = T.tactic, get = (id: number | null) => this.side(team).find((a) => a.id === id) ?? null; let wait = 0.9, taker: Agent | null = null;
    if (kind === 'corner') { T.stats.corners++; const top = this.ball.y < 34; x = gx; y = top ? 0 : WID; const left = this.fyOf(team, y) < 34; taker = get(left ? tac.cornersL : tac.cornersR); wait = 3.2; if (chance(this, 0.45)) this.say('corner', team, WORDS.corner); }
    if (kind === 'goalkick') { x = ox + dir * 6; y = 34; taker = this.gk(team); wait = 1.6; }
    if (kind === 'penalty') { x = gx - dir * 11; y = 34; taker = get(tac.penalties); wait = 4.2; this.excite = 1; }
    if (kind === 'kickoff') { taker = this.side(team).sort((a, b) => b.slot - a.slot)[0]; wait = this.lastGoal && this.steps - this.lastGoal.step < 3 ? 4 : 1.6; }
    if (kind === 'freekick') { const d = Math.hypot(gx - x, 34 - y); if (d < 36) { taker = get(tac.freeKicks); wait = 2.6; } else wait = 1.1; x = clamp(x, 1, LEN - 1); y = clamp(y, 1, WID - 1); }
    if (!taker) taker = this.side(team).filter((a) => !this.isGk(a) || kind === 'freekick' && this.fxOf(team, x) < 16).sort((a, b) => this.d2(a, { x, y }) - this.d2(b, { x, y }))[0] ?? this.side(team)[0];
    this.dead = { kind, team, x, y, wait, taker }; if (kind !== 'kickoff') { this.ball.x = x; this.ball.y = y; this.ball.z = 0; this.ball.px = x; this.ball.py = y; }
    this.lostAgo = 60; this.lastPass = null;
  }
  private setPiece(d: Dead) {
    const dir = this.teams[d.team].dir, gx = dir === 1 ? LEN : 0; if (d.kind === 'kickoff') { this.place(d.team, false); d.taker!.tx = LEN / 2; d.taker!.ty = WID / 2; return; }
    for (const k of [0, 1] as const) { const att = k === d.team; let i = 0; for (const a of this.side(k).sort((p, q) => this.n(q, 'heading') - this.n(p, 'heading'))) { if (this.isGk(a)) { a.tx = this.teams[k].dir === 1 ? (att ? 14 : 0.6) : att ? LEN - 14 : LEN - 0.6; a.ty = 34; continue; } if (a === d.taker) { a.tx = d.kind === 'penalty' ? d.x - dir * 2.5 : d.x; a.ty = d.y; a.sprint = true; continue; }
      if (d.kind === 'penalty') { a.tx = gx - dir * (18.5 + (i % 3) * 1.6); a.ty = 20 + i * 3 + (att ? 0 : 1.5); } else { const box = att ? i < 6 : i < 8; a.tx = gx - dir * (box ? 5 + ((i * 5) % 9) + (att ? 1.2 : 0) : 22 + (i % 3) * (att ? 12 : 7)); a.ty = box ? 26.5 + ((i * 7) % 15) + (att ? 0.8 : 0) : 20 + ((i * 11) % 28); } i++; } }
  }
  /** Kick-off positions. snap = put players there at once. */
  private place(k: 0 | 1, snap: boolean) { for (const a of this.agents) { if (!this.live(a)) continue; const sl = this.slotOf(a), dir = this.teams[a.team].dir, fx = a.slot === 0 ? 3 : 8 + (sl.y / 100) * 47, x = Math.min(fx, 51), y = 34 + (sl.x - 50) * 0.62; a.tx = dir === 1 ? x : LEN - x; a.ty = dir === 1 ? y : WID - y; if (snap) { a.x = a.tx; a.y = a.ty; a.vx = a.vy = 0; } } if (snap) { this.ball.x = LEN / 2; this.ball.y = WID / 2; this.ball.z = 0; } }
  private stepDead() {
    const d = this.dead!, b = this.ball; d.wait -= DT; if (d.kind === 'kickoff' && d.wait < 1.4) { b.x = LEN / 2; b.y = WID / 2; b.z = 0; } if (d.wait > 0) return; const h = d.taker && this.live(d.taker) ? d.taker : this.side(d.team).sort((a, c) => this.d2(a, d) - this.d2(c, d))[0]; if (!h) { this.finish(5400); return; }
    this.dead = null; h.x = lerp(h.x, d.x, 0.9); h.y = clamp(lerp(h.y, d.y, 0.9), 0, WID); this.last = d.team; const k = d.team, T = this.teams[k].tactic;
    if (d.kind === 'penalty') { h.x = d.x; h.y = d.y; this.shoot(h, 'penalty'); return; }
    if (d.kind === 'corner') { const box = this.side(k).filter((a) => a !== h && this.inBox(k, a.x, a.y)); if (box.length) { this.cross(h, box, true); return; } }
    if (d.kind === 'freekick') { const dist = Math.hypot(LEN - this.fxOf(k, d.x), 34 - d.y); if (dist < 29 && Math.abs(d.y - 34) < 17) { this.shoot(h, 'freekick'); return; } if (dist < 40) { const box = this.side(k).filter((a) => a !== h && this.fxOf(k, a.x) > 82); if (box.length > 1) { this.cross(h, box, true); return; } } }
    if (d.kind === 'goalkick' && (T.buildUp === 'long' || (T.buildUp === 'mixed' && chance(this, 0.45)))) { const m = weighted(this, this.side(k).filter((a) => this.slotOf(a).y > 40), (a) => Math.pow(Math.max(10, this.n(a, 'heading')), 2) * (a.role.id === 'target-man' ? 3 : 1)); const p = clamp(0.42 + (this.n(h, 'kicking') - 70) * 0.006 + (this.has(h, 'quarterback') ? 0.09 : 0), 0.2, 0.7), D = this.side(1 - k).filter((a) => !this.isGk(a)).sort((a, c) => this.d2(a, m) - this.d2(c, m))[0]; this.holder = h; this.pass(h, m, m.x, m.y, p, 23, 11, 'pass', D); return; }
    this.take(h); this.think = 0.1; if (d.kind === 'kickoff' || d.kind === 'throw') { const m = this.side(k).filter((a) => a !== h && !this.isGk(a)).sort((a, c) => this.d2(a, h) - this.d2(c, h))[int(this, 0, 1)]; if (m && this.dist(m, h) < 28) this.pass(h, m, m.x, m.y, 0.93, 14, d.kind === 'throw' ? 1.6 : 0.1, 'pass', null); }
  }

  // ---- shoot-out ----
  private startPens() { this.phase = 'pens'; this.say('whistle', null, ['Still level. It goes to penalties.']); const ord = (k: number) => this.side(k).sort((a, b) => (this.isGk(a) ? 1 : 0) - (this.isGk(b) ? 1 : 0) || this.n(b, 'finishing') + this.n(b, 'composure') + this.n(b, 'setPieces') - this.n(a, 'finishing') - this.n(a, 'composure') - this.n(a, 'setPieces')); const start = chance(this, 0.5) ? 0 : 1; this.pens = { kicks: [[], []], turn: start, timer: 2, stage: 'walk', taker: null, order: [ord(0), ord(1)], last: '', start }; this.teams[0].dir = 1; this.teams[1].dir = -1; for (const a of this.agents) if (this.live(a)) { const g = this.isGk(a), inGoal = g && a.team !== start; a.x = a.px = g ? LEN - (inGoal ? 0.6 : 5) : LEN - (a.team ? 31 : 36); a.y = a.py = g ? (inGoal ? 34 : 22) : 20 + a.slot * 2.7; a.vx = a.vy = 0; } }
  private stepPens() {
    const P = this.pens!, b = this.ball, k = P.turn, gk = this.gk(1 - k); this.steps++; b.px = b.x; b.py = b.y; b.pz = b.z; P.timer -= DT; this.excite *= 0.985;
    if (!P.taker) { P.taker = P.order[k][P.kicks[k].length % P.order[k].length]; b.x = b.px = LEN - 11; b.y = b.py = 34; b.z = 0; }
    for (const a of this.agents) if (this.live(a)) { a.sprint = a === P.taker; if (a === P.taker) { a.tx = LEN - 13.5; a.ty = 33; } else if (this.isGk(a)) { if (a === gk) { if (P.stage === 'walk') { a.tx = LEN - 0.6; a.ty = 34; a.sprint = true; } } else { a.tx = LEN - 5; a.ty = 22; a.sprint = true; } } else { a.tx = LEN - (a.team ? 31 : 36); a.ty = 20 + a.slot * 2.7; } }
    this.move(); if (this.flight) { const f = this.flight; f.t += DT; const u = clamp(f.t / f.T, 0, 1); b.x = lerp(f.fx, f.tx, u); b.y = lerp(f.fy, f.ty, u); b.z = u * f.h; if (u >= 1) this.flight = null; }
    if (P.timer > 0) return;
    if (P.stage === 'walk') { const t = P.taker, sk = (this.n(t, 'finishing') + this.n(t, 'composure') * 1.3 + this.n(t, 'setPieces')) / 3.3 - (gk ? (this.n(gk, 'reflexes') - 70) * 0.6 : -10), ok = chance(this, clamp(0.76 + (sk - 70) * 0.007 + (this.has(t, 'dead-ball') ? 0.04 : 0), 0.5, 0.93)), saved = !ok && chance(this, 0.7), ty = saved ? 34 + (chance(this, 0.5) ? 2 : -2) : ok ? 34 + (chance(this, 0.5) ? 1 : -1) * (1.2 + rnd(this) * 2) : 34 + (chance(this, 0.5) ? 5 : -5);
      this.flight = { fx: b.x, fy: b.y, tx: saved ? LEN - 0.8 : LEN + 0.6, ty, t: 0, T: 0.45, h: 1, kind: 'pen', by: t, to: null, out: ok ? 'goal' : saved ? 'save' : 'wide', cut: null, xg: 0.76, big: false, shotKind: 'penalty' }; if (gk) { gk.ty = saved ? ty : 34 + (chance(this, 0.6) ? -1 : 1) * Math.sign(ty - 34) * 2.4; gk.sprint = true; } P.kicks[k].push(ok); P.last = ok ? `${this.label(t.p)} scores` : saved ? `${this.label(t.p)} is denied by ${gk ? this.label(gk.p) : 'the keeper'}` : `${this.label(t.p)} misses the target`; P.stage = 'kick'; P.timer = 0.6; return; }
    if (P.stage === 'kick') { const ok = P.kicks[k][P.kicks[k].length - 1]; this.excite = 1.2; this.say(ok ? 'chance' : 'save', k, [`Shoot-out: ${P.last}.`], P.taker); P.stage = 'after'; P.timer = 1.3; return; }
    const g = P.kicks.map((x) => x.filter(Boolean).length), n = P.kicks.map((x) => x.length); const left = n.map((x) => Math.max(0, 5 - x)), over = n[0] >= 5 && n[1] >= 5 ? n[0] === n[1] && g[0] !== g[1] : g[0] > g[1] + left[1] || g[1] > g[0] + left[0];
    if (over) { this.finish(7200); return; } P.turn = (1 - k) as 0 | 1; P.taker = null; P.stage = 'walk'; P.timer = 3;
  }
  get pensScore(): [number, number] | null { return this.pens ? (this.pens.kicks.map((x) => x.filter(Boolean).length) as [number, number]) : null; }

  // ---- managers ----
  bestSub(k: 0 | 1, off: Agent): Player | null { const pos = this.pos(off); return this.teams[k].bench.filter((p) => (p.pos === 'GK') === (off.slot === 0)).sort((a, b) => effective(b, pos) - effective(a, pos))[0] ?? (off.slot === 0 ? null : this.teams[k].bench[0] ?? null); }
  /** Swap a bench player in. Returns an error in plain words, or null when done. */
  sub(k: 0 | 1, offId: number, onId: number): string | null {
    const T = this.teams[k], off = this.agents.find((a) => a.id === offId && this.live(a)), on = T.bench.find((p) => p.id === onId); if (T.subsLeft <= 0) return 'No substitutions left'; if (!off || off.team !== k) return 'That player is not on the pitch'; if (!on) return 'That player is not on the bench';
    const n = this.agent(on, k, off.slot, this.minute); off.on = false; off.to = this.minute; T.tactic.xi[off.slot] = on.id; T.bench = T.bench.filter((p) => p !== on); T.subsLeft--; n.x = n.px = off.x; n.y = n.py = off.y; n.talk = off.talk * 0.5; this.agents.push(n);
    if (this.holder === off) this.holder = n; if (this.flight) { if (this.flight.to === off) this.flight.to = n; if (this.flight.cut === off) this.flight.cut = n; } if (this.dead?.taker === off) this.dead.taker = n; const t = T.tactic; for (const f of ['captain', 'penalties', 'freeKicks', 'cornersL', 'cornersR'] as const) if (t[f] === off.id) t[f] = null; fillTakers(this.s, t);
    if (this.attention?.playerId === offId) this.attention = null; this.say('sub', k, WORDS.sub, n, off); return null;
  }
  setMentality(k: 0 | 1, m: number) { const T = this.teams[k].tactic, old = T.mentality; T.mentality = clamp(Math.round(m), -2, 2); if (T.mentality !== old) this.say('tactic', k, T.mentality > old ? WORDS.mentUp : WORDS.mentDown); }
  /** How much space a side leaves behind it by sending players forward. */
  private exposed(k: 0 | 1) { let n = 0; for (const a of this.agents) if (a.team === k && this.live(a) && !this.isGk(a)) n += a.role.push + (this.slotOf(a).duty === 'attack' ? 0.3 : 0); return clamp((n - 3) * 0.045, 0, 0.2) + Math.max(0, this.teams[k].tactic.mentality) * 0.05; }
  /** Swap whole style live. */
  setStyle(k: 0 | 1, id: string) { const T = this.teams[k].tactic, m = T.mentality; applyStyle(T, id); T.mentality = m; for (const a of this.side(k)) a.role = roleById(this.slotOf(a).role); this.say('tactic', k, ['New instructions for {t} from the touchline.']); }
  shout(k: 0 | 1, x: Shout) { const T = this.teams[k].tactic, add = (f: 'press' | 'line' | 'width' | 'tempo' | 'directness', v: number) => { T[f] = clamp(T[f] + v, 0, 100); }; if (x === 'press') { add('press', 22); add('line', 12); T.onLoss = 'counterpress'; } if (x === 'calm') { add('tempo', -20); add('directness', -18); T.onWin = 'keep'; } if (x === 'wide') add('width', 25); if (x === 'narrow') add('width', -25); if (x === 'direct') { add('directness', 25); add('tempo', 15); T.onWin = 'counter'; } if (x === 'drop') { add('line', -22); add('press', -18); T.onLoss = 'regroup'; } this.say('tactic', k, { press: ['{t} step up and squeeze the pitch.'], calm: ['{t} are told to slow it down.'], wide: ['{t} spread out to the touchlines.'], narrow: ['{t} tuck in and crowd the middle.'], direct: ['{t} look for the early ball.'], drop: ['{t} fall back into shape.'] }[x]); }
  private manage(k: 0 | 1) {
    const T = this.teams[k], m = this.minute, d = this.score[k] - this.score[1 - k], t = T.tactic; if (m < 46) return;
    if (k !== this.user) { const base = clamp(this.s.clubs[T.club.id].tactic.mentality, -2, 2), want = d < 0 ? (m > 80 ? 2 : m > 64 ? Math.max(1, base + 1) : base) : d > 0 && m > 76 ? Math.min(-1, base) : base; if (want !== t.mentality) this.setMentality(k, want); }
    if (T.subsLeft <= 0 || m < 54 || m - T.lastAi < 5) return; const quota = m < 62 ? 1 : m < 72 ? 3 : 5; if (5 - T.subsLeft >= quota) return;
    const off = this.side(k).filter((a) => !this.isGk(a) && a.from < m - 25).sort((a, b) => a.stam + a.rating * 4 - (a.yellow ? 8 : 0) - (b.stam + b.rating * 4 - (b.yellow ? 8 : 0)))[0]; if (!off || (off.stam > 72 && m < 75)) return; const on = this.bestSub(k, off); if (!on || on.pos === 'GK' || effective(on, this.pos(off)) < effective(off.p, this.pos(off)) * 0.8) return; T.lastAi = m; this.sub(k, off.id, on.id);
  }
  /** Half-time talk. Returns morale changes to apply to the save. */
  talk(kind: 'praise' | 'calm' | 'demand' | 'fire'): { playerId: number; delta: number }[] {
    if (this.user == null) return []; const d = this.score[this.user] - this.score[1 - this.user]; return this.side(this.user).map((a) => {
      const q = a.p.personality; let v = kind === 'praise' ? (d > 0 ? 3 : d === 0 ? 1.5 : -2) : kind === 'calm' ? (d < 0 ? 2 : 1) : kind === 'demand' ? (d <= 0 ? 2 : 0) : d < 0 ? 2.5 : -4;
      if (kind === 'fire' && (q === 'temperamental' || q === 'relaxed')) v -= 3; if (kind === 'demand' && (q === 'ambitious' || q === 'professional')) v += 1.5; if (kind === 'praise' && q === 'loyal') v += 1; if (a.rating < 6.2 && kind === 'praise') v -= 1; if (a.rating > 7.2 && kind === 'fire') v -= 2; a.talk = clamp(a.talk + v * 0.35, -2.5, 2.5); return { playerId: a.id, delta: Math.round(v) }; });
  }
  liveRating(a: Agent) { return clamp(a.rating, 3, 10); }
  statsNow(): [TeamMatchStats, TeamMatchStats] { const tot = this.teams[0].poss + this.teams[1].poss || 1; return this.teams.map((t, k) => { const h = Math.round((this.teams[0].poss / tot) * 100); return { ...t.stats, possession: t.poss + this.teams[1 - k].poss ? (k ? 100 - h : h) : 50, xg: +t.stats.xg.toFixed(2), passes: Math.round(t.stats.passes * STAT_SCALE), passPct: t.stats.passes ? Math.round((t.passOk / t.stats.passes) * 100) : 0 }; }) as [TeamMatchStats, TeamMatchStats]; }
  result(): MatchResult {
    const ratings: Record<number, number> = {}, minutes: Record<number, number> = {}, end = this.endClock / 60, d = this.score[0] - this.score[1];
    for (const a of this.agents) { const min = clamp((a.to ?? end) - a.from, 1, end); minutes[a.id] = min; let r = a.rating + (a.team ? -d : d) * 0.12 * (min / end); if (this.slotOf(a).y < 32 && min > 55) r += this.score[1 - a.team] === 0 ? 0.5 : 0; if (min < 25) r = lerp(6.4, r, 0.75); ratings[a.id] = +clamp(r, 3, 10).toFixed(1); }
    const best = [...this.agents].sort((a, b) => ratings[b.id] - ratings[a.id] || b.goals - a.goals)[0]; return { hg: this.score[0], ag: this.score[1], pens: this.pensScore, goals: this.goals, events: this.events, ratings, minutes, cards: this.cards, injuries: this.injuries, stats: this.statsNow(), motm: best?.id ?? null, attendance: this.attendance };
  }
}
