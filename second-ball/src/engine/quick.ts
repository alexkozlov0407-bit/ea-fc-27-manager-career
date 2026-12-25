import type { Club, Fixture, Goal, MatchResult, Player, Save, Tactic, TeamMatchStats } from './types';
import { available, clubPlayers, effective, userTactic } from './ratings';
import { autoPick } from './tactics';
import { chance, clamp, gauss, int, poisson, rnd, weighted } from './util';

/** The tactic a club will use for a match. AI clubs repick; the user's unavailable players are replaced only if fix is true. */
export function matchTactic(s: Save, clubId: number, fix = true): Tactic {
  if (clubId === s.clubId) {
    const t = userTactic(s);
    if (fix && t.xi.some((id) => id == null || !s.players[id] || s.players[id].clubId !== clubId || !available(s.players[id]))) {
      const squad = clubPlayers(s, clubId), used = new Set(t.xi);
      t.xi = t.xi.map((id, i) => {
        const p = id != null ? s.players[id] : null; if (p && p.clubId === clubId && available(p)) return id;
        const c = squad.filter((q) => available(q) && !used.has(q.id)).sort((a, b) => effective(b, t.slots[i].pos) - effective(a, t.slots[i].pos))[0]; if (c) used.add(c.id); return c ? c.id : id;
      });
      t.bench = t.bench.filter((id) => !t.xi.includes(id) && s.players[id]?.clubId === clubId);
    }
    return t;
  }
  const c = s.clubs[clubId]; autoPick(s, c.tactic, clubPlayers(s, clubId)); return c.tactic;
}
export interface Strength { att: number; mid: number; def: number; gk: number }
export function strength(s: Save, t: Tactic): Strength {
  const b = { att: [0, 0], mid: [0, 0], def: [0, 0] }; let gk = 30;
  t.slots.forEach((sl, i) => {
    const p = t.xi[i] != null ? s.players[t.xi[i]!] : null, v = p ? effective(p, sl.pos, sl.role) : 25;
    if (sl.pos === 'GK') { gk = v; return; }
    const d = sl.duty === 'attack' ? 0.18 : sl.duty === 'defend' ? -0.18 : 0;
    const w = sl.pos === 'ST' ? [1, 0.15, 0.02] : sl.pos === 'RW' || sl.pos === 'LW' ? [0.8, 0.4, 0.1] : sl.pos === 'AM' ? [0.6, 0.7, 0.1] : sl.pos === 'CM' ? [0.25, 1, 0.3] : sl.pos === 'DM' ? [0.08, 0.8, 0.6] : sl.pos === 'CB' ? [0.02, 0.1, 1] : [0.2, 0.3, 0.8];
    b.att[0] += v * (w[0] + d * 0.5); b.att[1] += w[0] + d * 0.5; b.mid[0] += v * w[1]; b.mid[1] += w[1]; b.def[0] += v * (w[2] - d * 0.4); b.def[1] += w[2] - d * 0.4;
  });
  const r = (a: number[], want: number) => (a[1] > 0 ? (a[0] / a[1]) * (0.86 + 0.14 * clamp(a[1] / want, 0.6, 1.25)) : 30);
  return { att: r(b.att, 3), mid: r(b.mid, 3.6), def: r(b.def, 4.2), gk };
}
/** Style match-ups: small, readable edges. Positive favours `a`. */
export function styleEdge(a: Tactic, b: Tactic): number {
  let e = 0;
  if (a.onWin === 'counter' && b.line > 60) e += 0.06 * (a.directness / 100 + 0.4); // runners in behind a high line
  if (a.press > 70 && b.buildUp === 'short') e += 0.05; if (a.press > 70 && b.buildUp === 'long') e -= 0.03;
  if (a.width > 70 && b.width < 40) e += 0.03; if (b.line < 30 && a.directness > 65) e -= 0.04;
  return e + (a.familiarity - b.familiarity) / 1500;
}
export const INJURIES: [string, number, number][] = [['bruised foot', 3, 8], ['tight calf', 5, 12], ['twisted ankle', 10, 25], ['hamstring strain', 14, 35], ['groin strain', 10, 28], ['knee ligament sprain', 30, 70], ['broken metatarsal', 45, 85], ['torn cruciate ligament', 160, 250]];
export function rollInjury(s: Save, clubId: number) { const [name, a, b] = weighted(s, INJURIES, (x) => 12 / Math.sqrt(x[1])); return { name, days: Math.max(2, Math.round(int(s, a, b) * (1.2 - s.clubs[clubId].facilities.medical * 0.04))) }; }

const teamStats = (): TeamMatchStats => ({ possession: 50, shots: 0, onTarget: 0, xg: 0, corners: 0, fouls: 0, passes: 0, passPct: 0, tackles: 0, saves: 0 });
/** Instant result used for all AI matches and the user's "Instant result". */
export function quickSim(s: Save, fx: Fixture): MatchResult {
  const ids = [fx.home, fx.away], tac = ids.map((i) => matchTactic(s, i)), st = tac.map((t) => strength(s, t));
  const diff = s.settings.difficulty, uAdj = ids.map((i) => (i === s.clubId ? [0.06, 0, -0.05, -0.1][diff - 1] : 0));
  const adv = fx.neutral ? 0 : 0.13;
  const exp = [0, 1].map((k) => { const o = 1 - k, m = tac[k].mentality, om = tac[o].mentality; return clamp(1.28 * Math.exp((st[k].att * 0.62 + st[k].mid * 0.38 - (st[o].def * 0.55 + st[o].mid * 0.2 + st[o].gk * 0.25)) / 13 + (k ? -adv : adv) + styleEdge(tac[k], tac[o]) + m * 0.07 + om * 0.05 + uAdj[k] - uAdj[o]), 0.12, 5.5); });
  const n = exp.map((l) => Math.min(9, poisson(s, l)));
  const goals: Goal[] = [], minutes: Record<number, number> = {}, ratings: Record<number, number> = {}, cards: MatchResult['cards'] = [], injuries: MatchResult['injuries'] = [], stats = [teamStats(), teamStats()] as [TeamMatchStats, TeamMatchStats];
  const share = clamp(50 + (st[0].mid - st[1].mid) * 1.1 + (tac[1].directness - tac[0].directness) * 0.09 + gauss(s, 0, 4), 24, 76);
  const played: Player[][] = [[], []];
  for (const k of [0, 1]) {
    const t = tac[k], xi = t.xi.filter((x): x is number => x != null).map((i) => s.players[i]).filter(Boolean), bench = t.bench.map((i) => s.players[i]).filter((p) => p && available(p) && !xi.includes(p));
    xi.forEach((p) => (minutes[p.id] = 90)); played[k] = [...xi];
    const outs = xi.filter((p) => p.pos !== 'GK').sort((a, b) => a.fitness - b.fitness + (rnd(s) - 0.5) * 18), subs = Math.min(int(s, 2, 5), bench.filter((b) => b.pos !== 'GK').length);
    for (let i = 0; i < subs; i++) { const on = bench.filter((b) => b.pos !== 'GK' && minutes[b.id] == null).sort((a, b) => effective(b, outs[i].pos) - effective(a, outs[i].pos))[0]; if (!on) break; const m = int(s, 55, 84); minutes[outs[i].id] = m; minutes[on.id] = 90 - m; played[k].push(on); }
    const o = stats[k]; o.possession = Math.round(k ? 100 - share : share); o.xg = +Math.max(0.1, exp[k] * 0.55 + n[k] * 0.42 + gauss(s, 0, 0.18)).toFixed(2);
    o.onTarget = n[k] + poisson(s, exp[k] * 1.7); o.shots = o.onTarget + poisson(s, 3 + exp[k] * 2.6); o.corners = poisson(s, 2 + exp[k] * 1.9); o.fouls = poisson(s, 11); o.passes = Math.round(o.possession * gauss(s, 8.6, 0.7)); o.passPct = Math.round(clamp(gauss(s, 70 + (st[k].mid - 55) * 0.4 - (t.directness - 45) * 0.1, 2.5), 58, 93)); o.tackles = poisson(s, 16);
  }
  for (const k of [0, 1]) {
    const pl = played[k], t = tac[k], mins = Array.from({ length: n[k] }, () => Math.min(90, Math.ceil(Math.pow(rnd(s), 0.88) * 93))).sort((a, b) => a - b);
    for (const min of mins) {
      if (chance(s, 0.03)) { const og = weighted(s, played[1 - k], (p) => (p.pos === 'CB' ? 4 : 1)); goals.push({ min, clubId: ids[k], playerId: og.id, assistId: null, kind: 'own' }); continue; }
      const pen = chance(s, 0.09), pk = pen && t.penalties != null && pl.find((p) => p.id === t.penalties);
      const sc = pk || weighted(s, pl, (p) => ({ ST: 6.6, RW: 5, LW: 5, AM: 4.4, CM: 3, DM: 1.5, RB: 1.1, LB: 1.1, CB: 1.5, GK: 0.002 })[p.pos] * Math.pow(p.attrs.finishing / 60, 1.5) * (minutes[p.id] / 90 + 0.15));
      const as = pen || chance(s, 0.24) ? null : weighted(s, pl.filter((p) => p !== sc), (p) => ({ ST: 3.4, RW: 6, LW: 6, AM: 7, CM: 4.5, DM: 2.2, RB: 3, LB: 3, CB: 0.6, GK: 0.1 })[p.pos] * Math.pow((p.attrs.vision + p.attrs.crossing) / 120, 2));
      const h = !pen && chance(s, 0.17); goals.push({ min, clubId: ids[k], playerId: sc.id, assistId: as?.id ?? null, kind: pen ? 'penalty' : h ? 'header' : chance(s, 0.12) ? 'long' : 'open' });
    }
    for (const p of pl) {
      const g = p.attrs, dirty = p.traits.includes('clean-tackler') ? 0.5 : p.personality === 'temperamental' ? 1.5 : 1, def = ['CB', 'DM', 'RB', 'LB', 'CM'].includes(p.pos) ? 1.3 : 0.7;
      if (chance(s, 0.0028 * def * dirty)) cards.push({ playerId: p.id, red: true, min: int(s, 20, 90) }); else if (chance(s, 0.13 * def * dirty * (minutes[p.id] / 90))) cards.push({ playerId: p.id, red: false, min: int(s, 8, 90) });
      if (chance(s, (0.0045 + Math.max(0, 75 - p.fitness) * 0.0004) * (minutes[p.id] / 90) * (1.3 - g.strength / 250))) injuries.push({ playerId: p.id, ...rollInjury(s, ids[k]) });
    }
  }
  goals.sort((a, b) => a.min - b.min);
  for (const k of [0, 1]) for (const p of played[k]) {
    const gs = goals.filter((g) => g.playerId === p.id && g.kind !== 'own').length, as = goals.filter((g) => g.assistId === p.id).length, og = goals.some((g) => g.playerId === p.id && g.kind === 'own'), back = ['GK', 'CB', 'RB', 'LB', 'DM'].includes(p.pos), conc = n[1 - k];
    let r = gauss(s, 6.55 + (p.ovr - (st[0].mid + st[1].mid) / 2) * 0.012, 0.42) + (n[k] - n[1 - k]) * 0.13 + gs * 0.95 + as * 0.6 - (og ? 1 : 0) + (back ? (conc === 0 ? 0.55 : -0.16 * (conc - 1)) : 0);
    const c = cards.find((x) => x.playerId === p.id); if (c) r -= c.red ? 1.5 : 0.2; ratings[p.id] = +clamp(r, 3, 10).toFixed(1);
  }
  stats[0].saves = Math.max(0, stats[1].onTarget - n[1]); stats[1].saves = Math.max(0, stats[0].onTarget - n[0]);
  let pens: [number, number] | null = null; if (fx.knockout && n[0] === n[1]) pens = shootout(s, st[0].gk - st[1].gk);
  const best = Object.entries(ratings).sort((a, b) => b[1] - a[1])[0];
  return { hg: n[0], ag: n[1], pens, goals, events: [], ratings, minutes, cards, injuries, stats, motm: best ? +best[0] : null, attendance: attendance(s, fx) };
}
export function shootout(s: Save, gkEdge = 0): [number, number] {
  const p = [clamp(0.76 + gkEdge * 0.004, 0.55, 0.9), clamp(0.76 - gkEdge * 0.004, 0.55, 0.9)], g: [number, number] = [0, 0];
  for (let i = 0; i < 5; i++) { for (const k of [0, 1]) { if (chance(s, p[k])) g[k]++; const left = [5 - i - 1, 5 - i - (k ? 1 : 0)]; if (g[0] > g[1] + left[1] || g[1] > g[0] + left[0]) return g; } }
  while (g[0] === g[1]) for (const k of [0, 1]) if (chance(s, p[k])) g[k]++;
  return g;
}
export function attendance(s: Save, fx: Fixture) { const h = s.clubs[fx.home], a = s.clubs[fx.away]; const big = h.rivals.includes(a.id) ? 0.08 : 0; const w = h.form.slice(-5).filter((x) => x === 'W').length; return Math.round(h.capacity * clamp((fx.compId === 'FR' ? 0.35 : 0.7) + a.rep / 500 + w * 0.02 + big + gauss(s, 0, 0.03), 0.2, 1)); }
