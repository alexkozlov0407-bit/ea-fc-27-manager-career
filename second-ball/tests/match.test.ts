import { expect, test } from 'vitest';
import type { Fixture } from '../src/engine/types';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { LiveMatch } from '../src/engine/match/live';
import { quickSim } from '../src/engine/quick';

const world = () => { const s = createWorld(777); startCareer(s, 17, { name: 'T', nat: 'ENG' }, defaultSettings()); return s; };
test('live engine is calibrated against quickSim', () => {
  const s = world(), N = Number(process.env.N ?? 220), ids = s.leagues[1].clubIds, out: any = {}; let t0 = Date.now();
  for (const eng of ['live', 'quick'] as const) {
    const a = { g: 0, sh: 0, ot: 0, xg: 0, co: 0, fo: 0, pp: 0, ps: 0, tk: 0, y: 0, r: 0, inj: 0, hw: 0, dr: 0, aw: 0, fav: 0, favL: 0, favN: 0, zero: 0, five: 0, rate: 0, rn: 0, pen: 0, head: 0, long: 0, as: 0, subs: 0 };
    for (let i = 0; i < N; i++) {
      const h = ids[i % 16], w = ids[(i * 5 + 3 + Math.floor(i / 16)) % 16]; if (h === w) continue; const f: Fixture = { id: 90000 + i, compId: 'L1', round: 1, label: '', day: s.day, home: h, away: w, neutral: false, knockout: false, result: null };
      s.rng = (s.rng + 991) | 0; let r; if (eng === 'live') { const m = new LiveMatch(s, f); m.simulateToEnd(); expect(m.phase).toBe('full'); r = m.result(); a.subs += r.events.filter((e) => e.type === 'sub').length; } else r = quickSim(s, f);
      a.g += r.hg + r.ag; for (const k of [0, 1]) { a.sh += r.stats[k].shots; a.ot += r.stats[k].onTarget; a.xg += r.stats[k].xg; a.co += r.stats[k].corners; a.fo += r.stats[k].fouls; a.pp += r.stats[k].passPct; a.ps += r.stats[k].passes; a.tk += r.stats[k].tackles; }
      a.y += r.cards.filter((c) => !c.red).length; a.r += r.cards.filter((c) => c.red).length; a.inj += r.injuries.length; r.hg > r.ag ? a.hw++ : r.hg < r.ag ? a.aw++ : a.dr++; if (r.hg + r.ag === 0) a.zero++; if (r.hg + r.ag >= 5) a.five++;
      const d = s.clubs[h].rep - s.clubs[w].rep; if (Math.abs(d) > 14) { a.favN++; const x = (r.hg - r.ag) * Math.sign(d); if (x > 0) a.fav++; if (x < 0) a.favL++; }
      for (const k in r.ratings) { a.rate += r.ratings[k]; a.rn++; } a.pen += r.goals.filter((g) => g.kind === 'penalty').length; a.head += r.goals.filter((g) => g.kind === 'header').length; a.long += r.goals.filter((g) => g.kind === 'long').length; a.as += r.goals.filter((g) => g.assistId).length;
    }
    const p = (x: number, d = N) => +(x / d).toFixed(2); out[eng] = { goals: p(a.g), xg: p(a.xg), shotsSide: p(a.sh, N * 2), otSide: p(a.ot, N * 2), cornersSide: p(a.co, N * 2), foulsSide: p(a.fo, N * 2), tacklesSide: p(a.tk, N * 2), passPct: p(a.pp, N * 2), passesSide: p(a.ps, N * 2), yellows: p(a.y), reds: p(a.r), inj: p(a.inj), H: p(a.hw), D: p(a.dr), A: p(a.aw), favWin: p(a.fav, a.favN), favLose: p(a.favL, a.favN), zero: p(a.zero), five: p(a.five), rating: p(a.rate, a.rn), pen: p(a.pen, a.g), head: p(a.head, a.g), long: p(a.long, a.g), assist: p(a.as, a.g), subs: p(a.subs), ms: Math.round((Date.now() - t0) / N) }; t0 = Date.now();
  }
  if (process.env.SHOW) process.stderr.write(JSON.stringify(out, null, 1) + '\n'); const L = out.live;
  expect(L.goals).toBeGreaterThan(2.3); expect(L.goals).toBeLessThan(3.2); expect(Math.abs(L.goals - L.xg)).toBeLessThan(0.45); expect(L.shotsSide).toBeGreaterThan(9.5); expect(L.shotsSide).toBeLessThan(15.5); expect(L.favWin).toBeGreaterThan(0.5); expect(L.rating).toBeGreaterThan(6.3); expect(L.rating).toBeLessThan(7);
}, 60000);
test('knock-out ties always produce a winner', () => {
  const s = world(); let pens = 0; for (let i = 0; i < 60; i++) { s.rng = (s.rng + 55) | 0; const m = new LiveMatch(s, { id: 500 + i, compId: 'CUP-ENG', round: 1, label: '', day: s.day, home: s.leagues[1].clubIds[i % 8], away: s.leagues[1].clubIds[8 + (i % 8)], neutral: true, knockout: true, result: null }); m.simulateToEnd(); const r = m.result(); if (r.hg === r.ag) { pens++; expect(r.pens).not.toBeNull(); expect(r.pens![0]).not.toBe(r.pens![1]); } else expect(r.pens).toBeNull(); }
  expect(pens).toBeGreaterThan(0);
}, 30000);
