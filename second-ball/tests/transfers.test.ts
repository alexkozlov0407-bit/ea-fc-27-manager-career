import { expect, test } from 'vitest';
import type { Deal, Save, Terms } from '../src/engine/types';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { advanceDay, closeSeason, finishUserMatch, startNextSeason } from '../src/engine/season';
import { clubPlayers } from '../src/engine/ratings';
import { resolveMail } from '../src/engine/inbox';
import * as T from '../src/engine/transfers';
import { nice } from '../src/engine/util';

const make = (seed = 7, club = 5) => { const s = createWorld(seed); startCareer(s, club, { name: 'T', nat: 'ENG' }, { ...defaultSettings(), sacking: false }); return s; };
const others = (s: Save) => Object.values(s.players).filter((p) => p.clubId != null && p.clubId !== s.clubId && !p.academy && !p.loan);
const step = (s: Save, n = 1) => { for (let i = 0; i < n; i++) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); } };
const get = (s: Save, id: number | string) => { if (typeof id === 'string') throw new Error(id); return s.deals.find((d) => d.id === id)!; };
const tidy = (s: Save, d: Deal) => { let g = 0; while (d.stage === 'club' && g++ < 40) { if (d.waitingUntil != null) step(s); else if (d.counter) { const e = T.acceptClub(s, d.id); if (e) throw new Error(e); } else T.sendOffer(s, d.id, { ...d.offer, fee: nice(d.x!.ask * 0.92) }); } };

test('buy: bid, counter, terms, signing', () => {
  const s = make(), me = s.clubs[s.clubId]; me.transferBudget = 80e6; me.balance = 200e6; me.wageBudget *= 1.6;
  const lvl = T.levelOf(me), t = others(s).filter((p) => Math.abs(p.ovr - lvl) < 4 && p.value < 25e6 && T.interest(s, p, me.id) > 45)[0], from = t.clubId!, d = get(s, T.startBid(s, t.id)), b0 = me.balance, n0 = clubPlayers(s, me.id).length;
  T.sendOffer(s, d.id, { ...d.offer, fee: nice(d.x!.ask * 0.85) }); expect(d.waitingUntil).not.toBeNull(); expect(T.sendOffer(s, d.id, d.offer)).toMatch(/thinking/);
  tidy(s, d); expect(d.stage).toBe('player'); const low: Terms = { ...d.counterTerms!, wage: nice(d.counterTerms!.wage * 0.8), signingBonus: 0 }; T.sendTerms(s, d.id, low); expect(d.patience).toBeLessThan(100); expect(d.stage).toBe('player');
  expect(T.acceptTerms(s, d.id)).toBeNull(); expect(d.stage).toBe('done'); expect(s.players[t.id].clubId).toBe(me.id); expect(s.players[t.id].contract!.wage).toBe(d.terms!.wage); expect(me.balance).toBeLessThan(b0); expect(clubPlayers(s, me.id).length).toBe(n0 + 1); expect(clubPlayers(s, from).some((p) => p.id === t.id)).toBe(false);
  expect(new Set(clubPlayers(s, me.id).map((p) => p.squadNo)).size).toBe(n0 + 1);
});
test('insulting bids end the talks, budget is enforced, shut window refuses', () => {
  const s = make(); const me = s.clubs[s.clubId], big = others(s).sort((a, b) => b.value - a.value)[0], d = get(s, T.startBid(s, big.id)); expect(T.sendOffer(s, d.id, { ...d.offer, fee: me.transferBudget * 3 })).toMatch(/over your transfer budget/);
  let g = 0; while (d.stage === 'club' && g++ < 30) { if (d.waitingUntil != null) step(s); else T.sendOffer(s, d.id, { ...d.offer, fee: 100000 }); } expect(d.stage).toBe('collapsed'); expect(T.startBid(s, big.id)).toMatch(/will not talk/);
  s.day += 80; expect(T.startBid(s, others(s).find((p) => T.yearsLeft(s, p) > 2)!.id)).toMatch(/window is shut/);
});
test('sell-on, instalments and swaps pay out', () => {
  const s = make(), me = s.clubs[s.clubId]; me.transferBudget = 90e6; me.balance = 300e6; const p = clubPlayers(s, me.id)[8], buyer = s.clubs[20], b = me.balance;
  T.movePlayer(s, p.id, buyer.id, 10e6, { sellOnPct: 20, instalments: 2 }); expect(me.balance).toBe(b + 5e6); expect(T.duePayments(s).length).toBe(1); expect(s.tactics.every((t) => !t.xi.includes(p.id) && !t.bench.includes(p.id))).toBe(true);
  const b2 = me.balance; T.movePlayer(s, p.id, 30, 20e6, {}); expect(me.balance).toBe(b2 + 4e6); expect(p.sellOn).toBeNull();
  const lvl = T.levelOf(me), t = others(s).find((q) => Math.abs(q.ovr - lvl) < 4 && T.interest(s, q, me.id) > 45)!, sw = clubPlayers(s, me.id).find((q) => q.pos !== 'GK' && T.interest(s, q, t.clubId!) > 30)!, d = get(s, T.startBid(s, t.id)), seller = t.clubId!;
  expect(T.sendOffer(s, d.id, { ...d.offer, fee: nice(d.x!.ask), swapPlayerId: sw.id })).toBeNull(); tidy(s, d); me.wageBudget *= 3; expect(T.acceptTerms(s, d.id)).toBeNull(); expect(sw.clubId).toBe(seller); expect(t.clubId).toBe(me.id);
});
test('renewal, listing, release, budget slider', () => {
  const s = make(), me = s.clubs[s.clubId]; me.wageBudget *= 1.5; const p = clubPlayers(s, me.id).sort((a, b) => a.contract!.until - b.contract!.until)[0], d = get(s, T.startRenewal(s, p.id)); expect(T.acceptTerms(s, d.id)).toBeNull(); expect(p.contract!.until).toBe(s.season + d.terms!.years); expect(p.promise ? p.promise.target : 1).toBeGreaterThan(0);
  T.moveBudget(s, 0.25); expect(T.budgetShare(s)).toBeCloseTo(0.25, 2); T.moveBudget(s, 1); expect(T.wageRoom(s)).toBeLessThanOrEqual(1);
  const q = clubPlayers(s, me.id).find((x) => x.pos === 'CB')!; T.setListed(s, q.id, 'transfer', 5e6); expect(q.askingPrice).toBe(5e6); expect(T.releasePlayer(s, q.id)).toBeNull(); expect(q.clubId).toBeNull();
  for (const x of clubPlayers(s, me.id).filter((y) => y.pos === 'GK').slice(1)) T.releasePlayer(s, x.id); expect(clubPlayers(s, me.id).filter((y) => y.pos === 'GK').length).toBe(2);
});
test('other clubs list players for loan and for sale from day one', () => { const s = make(); T.market(s); const n = (k: string) => others(s).filter((p) => p.listed === k).length; expect(n('loan')).toBeGreaterThan(100); expect(n('transfer')).toBeGreaterThan(100); });

test('loans in and out come home, options work', () => {
  const s = make(), me = s.clubs[s.clubId]; me.wageBudget *= 2; me.transferBudget = 90e6; me.balance = 2e8; const lvl = T.levelOf(me), out = clubPlayers(s, me.id).filter((p) => p.pos === 'CM').pop()!;
  const cand = others(s).filter((p) => p.ovr > lvl - 6 && T.interest(s, p, me.id) > 30); let d: Deal | null = null; for (const p of cand) { const r = T.startBid(s, p.id, true); if (typeof r === 'number') { d = get(s, r); break; } }
  expect(d).not.toBeNull(); const p = s.players[d!.playerId], own = p.clubId!; T.sendOffer(s, d!.id, { ...d!.offer, wageShare: 100, fee: d!.x!.loanAsk!.fee, optionFee: d!.x!.loanAsk!.option }); let g = 0; while (d!.stage === 'club' && g++ < 20) { if (d!.waitingUntil != null) step(s); else T.acceptClub(s, d!.id); } expect(T.acceptTerms(s, d!.id)).toBeNull(); expect(p.clubId).toBe(me.id); expect(p.loan!.fromClubId).toBe(own);
  T.movePlayer(s, out.id, 40, 0, { loan: { until: s.day + 300, wageShare: 50, optionFee: null } }); expect(T.loanedOut(s, me.id)).toContain(out); T.seasonContracts(s); expect(out.loan).toBeNull(); expect(p.loan).toBeNull();
});
test('incoming bids arrive and mail buttons work', () => {
  const s = make(11, 17); for (const p of clubPlayers(s, s.clubId).slice(12, 18)) T.setListed(s, p.id, 'transfer', Math.round(p.value * 0.9)); let bids = 0, sold = 0; for (let i = 0; i < 55; i++) { step(s); for (const m of s.mail.filter((x) => x.actions?.some((a) => a.id === 'deal.accept') && !x.answered)) { bids++; resolveMail(s, m.id, 'deal.accept'); expect(m.answered).toBeTruthy(); if (m.answered === 'Accepted') sold++; } } console.log('bids', bids, 'sold', sold); expect(bids).toBeGreaterThan(1); expect(sold).toBeGreaterThan(0);
});
test('ten season soak', () => {
  const s = make(99, 17), t0 = Date.now(); let offers = 0;
  for (let y = 0; y < 10; y++) {
    const start = s.transfers.length; void start; let guard = 0; const seen = new Set<object>(); let fees = 0, n = 0, top = 0, loans = 0;
    for (;;) { const st = advanceDay(s); for (const x of s.transfers) { if (seen.has(x) || x.day < s.day - 1) break; seen.add(x); if (x.to != null) { x.loan ? loans++ : n++; fees += x.fee; top = Math.max(top, x.fee); } } offers += s.mail[0]?.actions ? 1 : 0; if (st?.why === 'match') finishUserMatch(s, st.fixtureId); if (st?.why === 'season-end') break; if (++guard > 900) throw new Error('stuck'); }
    const sizes = Object.values(s.clubs).map((c) => clubPlayers(s, c.id).length), bal = Object.values(s.clubs).filter((c) => c.id !== s.clubId).map((c) => c.balance);
    console.log(s.season, 'moves', n, 'loans', loans, 'avg', (fees / Math.max(1, n) / 1e6).toFixed(1), 'top', (top / 1e6).toFixed(0), 'squads', Math.min(...sizes), Math.max(...sizes), 'mine', clubPlayers(s, s.clubId).length, 'bal', (Math.min(...bal) / 1e6).toFixed(0), (Math.max(...bal) / 1e6).toFixed(0), 'players', Object.keys(s.players).length, 'free', Object.values(s.players).filter((p) => p.clubId == null).length, 'best', Math.max(...Object.values(s.players).map((p) => p.ovr)), ((Date.now() - t0) / 1000).toFixed(1) + 's');
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11); expect(Math.max(...sizes)).toBeLessThanOrEqual(34); for (const p of Object.values(s.players)) { expect(Number.isFinite(p.value + p.ovr + (p.contract?.wage ?? 0))).toBe(true); if (p.clubId != null && !p.academy && !p.contract) throw new Error('no contract ' + p.id); }
    for (const c of Object.values(s.clubs)) expect(Number.isFinite(c.balance + c.transferBudget + c.wageBudget)).toBe(true); closeSeason(s); startNextSeason(s);
  }
}, 60000);
