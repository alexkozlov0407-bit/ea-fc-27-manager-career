// The player market: moves, bids, talks, loans, contracts, and what every other club gets up to.
import type { Club, Deal, Offer, Player, Pos, Save, SquadRole, Terms } from './types';
import { calcValue, clubPlayers, fairWage, fullName, touchSquads } from './ratings';
import { genPlayer, randomNat, roleFor, windowInfo, windowOpen, windows } from './world';
import { fillTakers } from './tactics';
import { post } from './finance';
import { makePromise } from './growth';
import { onMail, postNews, sendMail } from './inbox';
import { ageOn, chance, clamp, dayOf, fmtDay, int, money, nice, nid, pick, poisson, rnd, weekday, ymd } from './util';

declare module './types' {
  interface Payment { day: number; amount: number; from: number | null; to: number | null; note: string }
  interface PreContract { playerId: number; terms: Terms; toClubId: number }
  interface Market { payments: Payment[]; watch: number[]; cool: Record<number, number>; pre: PreContract[]; presets?: { name: string; f: Record<string, unknown> }[] }
  interface Save { market?: Market }
  interface Offer { obligation?: boolean }
  interface Loan { obligation?: boolean }
  /** Hidden side of the talks. */
  interface Deal { x?: { ask: number; floor: number; rounds: number; known: string[]; last: number; pre?: boolean; clause?: boolean; free?: boolean; loanAsk?: { fee: number; wageShare: number; option: number }; option?: boolean } }
}
export const SQUAD_MAX = 32, SQUAD_MIN = 16, WATCH_MAX = 6, KEEP = 0.85; // KEEP = share of sales the board returns to the budget
export function market(s: Save) { if (!s.market) { s.market = { payments: [], watch: [], cool: {}, pre: [] }; aiListings(s); } return s.market; }
const hash = (n: number, k = 0) => ((Math.imul(n ^ (k * 7919), 2654435761) >>> 8) % 1000) / 1000; // stable 0-1 per player
const age = (s: Save, p: Player) => ageOn(p.born, s.day);
const contractLeft = (s: Save, p: Player) => (p.contract ? p.contract.until - s.season : 0);
export const yearsLeft = contractLeft;
export const levelOf = (c: Club) => 42 + c.rep * 0.42; // typical rating of a regular at this club
export const marketOpen = (s: Save) => !s.settings.windowsStrict || windowOpen(s);
const nearDeadline = (s: Save) => s.settings.windowsStrict && windowInfo(s).open && windowInfo(s).days <= 2;
const active = (d: Deal) => d.stage === 'club' || d.stage === 'player';
export const activeDeals = (s: Save) => s.deals.filter(active);
export const dealFor = (s: Save, playerId: number) => s.deals.find((d) => d.playerId === playerId && active(d));
const blankOffer = (o: Partial<Offer> = {}): Offer => ({ fee: 0, sellOnPct: 0, swapPlayerId: null, loan: false, loanSeasons: 1, wageShare: 100, optionFee: null, instalments: 1, ...o });

// ---- wages and budgets ----
let moves = 0, outFor: Save | null = null, outV = -1, outMap = new Map<number, Player[]>();
/** Players a club has sent out on loan. */
export function loanedOut(s: Save, clubId: number): Player[] {
  if (outFor !== s || outV !== moves) { outFor = s; outV = moves; outMap = new Map(); for (const k in s.players) { const p = s.players[k]; if (p.loan) { const a = outMap.get(p.loan.fromClubId); a ? a.push(p) : outMap.set(p.loan.fromClubId, [p]); } } }
  return outMap.get(clubId) ?? [];
}
export function wageBill(s: Save, clubId: number) {
  let t = 0; for (const p of clubPlayers(s, clubId)) if (p.contract) t += p.loan ? (p.contract.wage * p.loan.wageShare) / 100 : p.contract.wage;
  for (const p of loanedOut(s, clubId)) if (p.contract) t += (p.contract.wage * (100 - p.loan!.wageShare)) / 100; return Math.round(t);
}
export const wageRoom = (s: Save, clubId = s.clubId) => s.clubs[clubId].wageBudget - wageBill(s, clubId);
const pot = (s: Save) => { const c = s.clubs[s.clubId]; return Math.max(0, c.transferBudget + (c.wageBudget - wageBill(s, c.id)) * 52); };
/** Share of the spare money that sits in the transfer budget, 0-1. */
export const budgetShare = (s: Save) => { const t = pot(s); return t > 0 ? clamp(s.clubs[s.clubId].transferBudget / t, 0, 1) : 0; };
export function moveBudget(s: Save, share: number) { const c = s.clubs[s.clubId], t = pot(s), k = clamp(share, 0, 1), bill = wageBill(s, c.id); c.transferBudget = Math.round(t * k); c.wageBudget = Math.round(bill + (t * (1 - k)) / 52); }

// ---- scouting knowledge ----
export function knowledge(s: Save, p: Player) {
  if (p.clubId === s.clubId || p.loan?.fromClubId === s.clubId) return 100;
  const me = s.clubs[s.clubId], c = p.clubId != null ? s.clubs[p.clubId] : null;
  return clamp(Math.max(s.scouted[p.id] ?? 0, clamp((p.ovr - 58) * 3.2, 0, 92) + (c?.leagueId === me.leagueId ? 28 : c?.nation === me.nation ? 14 : 0) + 12), 0, 100);
}
const band = (v: number, k: number, id: number, salt: number, w: number): [number, number] => { if (k >= 90) return [v, v]; const width = Math.max(1, Math.round(((100 - k) / 100) * w)), off = Math.round(hash(id, salt) * width); return [clamp(v - off, 20, 99), clamp(v - off + width, 20, 99)]; };
/** What you believe the overall rating is. Equal numbers mean you know it. */
export const knowledgeRange = (s: Save, p: Player): [number, number] => band(Math.round(p.ovr), knowledge(s, p), p.id, 1, 11);
export const potentialRange = (s: Save, p: Player): [number, number] => { const r = band(Math.round(p.pot), knowledge(s, p) - 12, p.id, 2, 16), o = knowledgeRange(s, p); return [Math.max(r[0], o[0]), Math.max(r[1], o[1])]; };
export function toggleWatch(s: Save, playerId: number): string | null { const m = market(s); if (m.watch.includes(playerId)) { m.watch = m.watch.filter((x) => x !== playerId); return null; } if (m.watch.length >= WATCH_MAX) return `You can only watch ${WATCH_MAX} players at once`; m.watch.push(playerId); return null; }
export function toggleShortlist(s: Save, playerId: number) { if (s.shortlist.includes(playerId)) { s.shortlist = s.shortlist.filter((x) => x !== playerId); const m = market(s); m.watch = m.watch.filter((x) => x !== playerId); } else s.shortlist.unshift(playerId); }

// ---- moving a player: the only place clubId changes ----
export interface MoveOpts { terms?: Terms; loan?: { until: number; wageShare: number; optionFee: number | null; obligation?: boolean }; sellOnPct?: number; instalments?: 1 | 2 | 3; quiet?: boolean; keepTerms?: boolean }
function dropRefs(s: Save, clubId: number, pid: number) {
  for (const t of clubId === s.clubId ? s.tactics : [s.clubs[clubId].tactic]) {
    t.xi = t.xi.map((x) => (x === pid ? null : x)); t.bench = t.bench.filter((x) => x !== pid);
    for (const k of ['captain', 'penalties', 'freeKicks', 'cornersL', 'cornersR'] as const) if (t[k] === pid) t[k] = null; if (clubId === s.clubId) fillTakers(s, t);
  }
}
const WANT: Record<Pos, number[]> = { GK: [1, 13, 31, 25], RB: [2, 12, 22], CB: [4, 5, 6, 15, 26], LB: [3, 14, 23], DM: [6, 16, 24], CM: [8, 18, 28, 14], AM: [10, 20, 27], RW: [7, 17, 27], LW: [11, 21, 29], ST: [9, 19, 29, 30] };
function freeNumber(s: Save, clubId: number, pos: Pos) { const u = new Set(clubPlayers(s, clubId).map((p) => p.squadNo)); for (const n of WANT[pos]) if (!u.has(n)) return n; for (let n = 2; n < 99; n++) if (!u.has(n)) return n; return 99; }
/** Pay `amount` from one club to another; null = outside the game. The user's side goes through the ledger. */
function pay(s: Save, from: number | null, to: number | null, amount: number, note: string) {
  if (!(amount > 0)) return;
  if (from != null) { const c = s.clubs[from]; if (from === s.clubId) { post(s, 'transfer-out', -amount, note); c.transferBudget = Math.max(0, c.transferBudget - amount); } else { c.balance -= amount; c.transferBudget = Math.max(0, c.transferBudget - amount); } }
  if (to != null) { const c = s.clubs[to]; if (to === s.clubId) { post(s, 'transfer-in', amount, note); c.transferBudget += amount * KEEP; } else { c.balance += amount; c.transferBudget += amount * 0.7; } }
}
export function movePlayer(s: Save, playerId: number, toClubId: number | null, fee = 0, opts: MoveOpts = {}) {
  const p = s.players[playerId], from = p.clubId, name = fullName(p), n = opts.instalments ?? 1, m = market(s); fee = Math.max(0, Math.round(fee));
  if (from != null) dropRefs(s, from, p.id);
  const part = Math.round(fee / n); pay(s, toClubId, from, part, name); for (let i = 1; i < n; i++) m.payments.push({ day: s.day + 365 * i, amount: part, from: toClubId, to: from, note: `${name}, payment ${i + 1} of ${n}` });
  if (!opts.loan) {
    if (p.sellOn && from != null && fee > 0 && p.sellOn.clubId !== from) { const cut = Math.round((fee * p.sellOn.pct) / 100); pay(s, from, p.sellOn.clubId, cut, `${name}, ${p.sellOn.pct}% sell-on`); if (p.sellOn.clubId === s.clubId) sendMail(s, { from: 'Finance director', tag: 'transfer', subject: `Sell-on money for ${p.last}`, body: `${name} has moved on for ${money(fee)}. Our ${p.sellOn.pct}% clause pays ${money(cut)}.`, playerId: p.id }); }
    p.sellOn = opts.sellOnPct && from != null ? { clubId: from, pct: opts.sellOnPct } : null; p.loan = null;
  }
  p.clubId = toClubId; if (toClubId != null) p.academy = false; touchSquads(); moves++;
  if (opts.loan) p.loan = { fromClubId: from!, ...opts.loan };
  else if (toClubId == null) p.contract = null;
  else if (opts.terms) { const t = opts.terms; p.contract = { wage: t.wage, until: s.season + t.years, role: t.role, releaseClause: t.releaseClause, signingBonus: t.signingBonus, goalBonus: t.goalBonus }; if (t.signingBonus > 0) { if (toClubId === s.clubId) post(s, 'bonus', -t.signingBonus, `${name}, signing bonus`); else s.clubs[toClubId].balance -= t.signingBonus; } }
  else if (!opts.keepTerms || !p.contract) p.contract = defaultTerms(s, p, toClubId);
  if (toClubId != null) { p.squadNo = 0; p.squadNo = freeNumber(s, toClubId, p.pos); }
  p.listed = 'none'; p.askingPrice = null; p.promise = null; p.unrest = 0; p.morale = clamp(p.morale + 8, 0, 100); p.value = calcValue(p, s.day, s.season);
  if (toClubId === s.clubId) { s.shortlist = s.shortlist.filter((x) => x !== p.id); m.watch = m.watch.filter((x) => x !== p.id); for (const t of s.tactics) if (t.bench.length < 9 && !opts.quiet) t.bench.push(p.id); }
  s.transfers.unshift({ day: s.day, playerId: p.id, name, from, to: toClubId, fee, loan: !!opts.loan }); if (s.transfers.length > 1500) s.transfers = s.transfers.filter((x, i) => i < 1150 || x.from === s.clubId || x.to === s.clubId).slice(0, 1450);
  if (toClubId != null && !opts.quiet) {
    const mine = toClubId === s.clubId || from === s.clubId, local = s.clubs[toClubId].leagueId === s.clubs[s.clubId].leagueId, c = s.clubs[toClubId];
    if (mine || fee >= 35e6 || (local && fee >= Math.max(1.5e6, c.rep * 9e4))) postNews(s, { headline: opts.loan ? `${p.last} joins ${c.short} on loan` : fee >= 60e6 ? `${c.short} pay ${money(fee)} for ${p.last}` : `${p.last} signs for ${c.short}`, body: `${name}, ${age(s, p)}, moves ${from != null ? `from ${s.clubs[from].name} ` : 'as a free agent '}to ${c.name}${fee ? ` for ${money(fee)}` : ''}${opts.loan ? ` until ${fmtDay(opts.loan.until)}` : ''}.`, kind: 'transfer', playerId: p.id, clubId: toClubId, big: mine || fee >= 60e6 });
  }
}
function returnLoan(s: Save, p: Player) {
  const l = p.loan!, at = p.clubId; if (at != null) dropRefs(s, at, p.id); p.loan = null; p.clubId = l.fromClubId; touchSquads(); moves++; p.squadNo = 0; p.squadNo = freeNumber(s, l.fromClubId, p.pos); p.listed = 'none'; p.promise = null;
  if (l.fromClubId === s.clubId || at === s.clubId) sendMail(s, { from: 'Player liaison', tag: 'squad', subject: l.fromClubId === s.clubId ? `${p.last} is back from loan` : `${p.last}'s loan has ended`, body: l.fromClubId === s.clubId ? `${fullName(p)} returns from ${at != null ? s.clubs[at].name : 'loan'} after ${p.stats.apps} appearances this season.` : `${fullName(p)} has gone back to ${s.clubs[l.fromClubId].name}.`, playerId: p.id });
}
function defaultTerms(s: Save, p: Player, clubId: number) { const a = age(s, p), role = expectedRole(s, p, clubId); return { wage: nice(fairWage(p.ovr, a, s.clubs[clubId].rep) * (0.88 + rnd(s) * 0.24)), until: s.season + (a > 32 ? int(s, 1, 2) : int(s, 2, 5)), role, releaseClause: null, signingBonus: 0, goalBonus: 0 }; }

// ---- squad limits ----
/** Reason this player cannot leave the user's squad, or null. */
export function cannotLose(s: Save, p: Player, clubId = s.clubId): string | null { const sq = clubPlayers(s, clubId); if (sq.length <= SQUAD_MIN) return `The squad cannot drop below ${SQUAD_MIN} players`; if (p.pos === 'GK' && sq.filter((q) => q.pos === 'GK').length <= 2) return 'You need two goalkeepers on the books'; return null; }
export const releaseCost = (s: Save, p: Player) => (p.contract ? Math.round((p.contract.wage * Math.max(0, dayOf(p.contract.until, 6, 30) - s.day)) / 7 * 0.45) : 0);
export function releasePlayer(s: Save, playerId: number): string | null {
  const p = s.players[playerId]; if (!p || p.clubId !== s.clubId) return 'Not your player'; if (p.loan) return 'They are only here on loan'; const no = p.academy ? null : cannotLose(s, p); if (no) return no;
  const c = releaseCost(s, p), name = fullName(p); if (c > Math.max(0, s.clubs[s.clubId].balance)) return `The pay-off is ${money(c)} and the club cannot cover it`; if (c) post(s, 'wages', -c, `${name}, contract pay-off`);
  s.deals.filter((d) => d.playerId === p.id && active(d)).forEach((d) => fold(s, d, 'The player has been released.')); movePlayer(s, p.id, null, 0, { quiet: true }); postNews(s, { headline: `${p.last} released`, body: `${name} has left ${s.clubs[s.clubId].name} by mutual consent.`, kind: 'transfer', playerId: p.id, clubId: s.clubId }); return null;
}
export function setListed(s: Save, playerId: number, how: 'none' | 'transfer' | 'loan', price?: number | null) {
  const p = s.players[playerId]; if (p.loan && p.loan.fromClubId !== s.clubId) return; if (how !== 'none' && p.listed === 'none') p.morale = clamp(p.morale - (p.contract?.role === 'star' ? 14 : p.contract?.role === 'starter' ? 8 : 2), 0, 100);
  p.listed = how; p.askingPrice = how === 'transfer' ? Math.round(price ?? p.askingPrice ?? askPrice(s, p, null)) : null;
}

// ---- judgement ----
const ORDER: SquadRole[] = ['prospect', 'backup', 'rotation', 'starter', 'star'];
export const ROLE_NAME: Record<SquadRole, string> = { star: 'Key player', starter: 'Regular starter', rotation: 'Rotation', backup: 'Backup', prospect: 'One for later' };
export const ROLE_NEXT = ORDER;
export function expectedRole(s: Save, p: Player, clubId: number): SquadRole { const sq = clubPlayers(s, clubId).filter((q) => q !== p), rank = sq.filter((q) => q.ovr > p.ovr).length, ahead = sq.filter((q) => (q.pos === p.pos || q.alt.includes(p.pos)) && q.ovr > p.ovr).length, cap = ['CB', 'CM', 'ST'].includes(p.pos) ? 2 : 1; const r = roleFor(ahead >= cap ? Math.max(rank, 11) : Math.min(rank, 14), age(s, p)); return ahead < cap && r === 'rotation' ? 'starter' : r; }
/** 0-100: how much the player likes the idea of joining this club. */
export function interest(s: Save, p: Player, clubId: number): number {
  const c = s.clubs[clubId], cur = p.clubId != null ? s.clubs[p.loan?.fromClubId ?? p.clubId] : null, amb = p.personality === 'ambitious' ? 1.35 : p.personality === 'loyal' ? 0.8 : 1;
  const base = cur ? 50 + (c.rep - cur.rep) * 1.25 * amb : 62 + (c.rep - (p.ovr - 42) / 0.42) * 0.9; const er = ORDER.indexOf(expectedRole(s, p, clubId)), now = p.contract ? ORDER.indexOf(p.contract.role) : 2;
  return Math.round(clamp(base + (er - now) * 6 + p.unrest * 0.28 + (p.listed !== 'none' ? 12 : 0) + (p.morale < 40 ? 8 : 0) - (p.personality === 'loyal' && cur ? 10 : 0) - (cur?.rivals.includes(clubId) ? 12 : 0) + (hash(p.id, clubId) - 0.5) * 14 + (clubId === s.clubId ? (s.manager.rep - 45) * 0.12 : 0), 0, 100));
}
export const interestWord = (v: number) => (v >= 72 ? 'Keen' : v >= 50 ? 'Open to it' : v >= 28 ? 'Unsure' : 'Not interested');
/** What the owning club really wants. buyer null = open market. */
export function askPrice(s: Save, p: Player, buyer: number | null): number {
  if (p.clubId == null) return 0; const own = s.clubs[p.clubId], sq = clubPlayers(s, p.clubId), rank = sq.filter((q) => q.ovr > p.ovr).length, depth = sq.filter((q) => q !== p && (q.pos === p.pos || q.alt.includes(p.pos))).length, left = contractLeft(s, p), b = buyer != null ? s.clubs[buyer] : null;
  let k = rank < 3 ? 1.5 : rank < 11 ? 1.24 : rank < 18 ? 1.02 : 0.86; if (rank < 3 && left >= 3) k += 0.25; if (age(s, p) < 22 && p.pot - p.ovr >= 8) k += 0.18; if (depth < 2) k += 0.12; if (own.balance < 0) k -= 0.12;
  if (b) { if (own.rivals.includes(b.id)) k += 0.25; else if (own.leagueId === b.leagueId) k += 0.07; if (nearDeadline(s)) k += rank < 14 ? 0.12 : -0.05; } k -= p.unrest * 0.0022; k *= 0.95 + hash(p.id, s.season) * 0.14;
  let v = p.value * Math.max(0.6, k); if (p.listed === 'transfer') v = p.askingPrice ?? p.value * Math.min(k, 0.95); if (p.contract?.releaseClause) v = Math.min(v, p.contract.releaseClause); return nice(v);
}
export interface Clue { id: string; text: string }
function sellerMind(s: Save, d: Deal) {
  const p = s.players[d.playerId], c = s.clubs[d.dir === 'in' ? d.otherClubId! : s.clubId], sq = clubPlayers(s, c.id), depth = sq.filter((q) => q !== p && q.pos === p.pos).length, young = age(s, p) < 24, poor = c.balance < c.transferBudget * 0.4 + 2e6;
  return { inst: poor ? [1, 0.9, 0.8] : [1, 0.965, 0.93], sellOn: young ? 0.75 : 0.35, swap: depth < 2 ? 1.05 : 0.8, clues: [
    poor ? { id: 'cash', text: 'They need the money now, so instalments count for less' } : { id: 'cash', text: 'Spreading the fee does not bother them much' },
    young ? { id: 'future', text: 'They expect the price to rise and value a sell-on share' } : { id: 'future', text: 'A sell-on share means little to them at this age' },
    depth < 2 ? { id: 'cover', text: `They are short at ${p.pos} and would welcome a player in return` } : { id: 'cover', text: `They have cover at ${p.pos}, so a swap only trims the price` },
    c.rivals.includes(d.dir === 'in' ? s.clubId : d.otherClubId!) ? { id: 'mood', text: 'Selling to a rival costs extra' } : p.unrest > 45 ? { id: 'mood', text: 'The player wants out and they know it' } : { id: 'mood', text: contractLeft(s, p) <= 1 ? 'The contract is running down, which weakens their hand' : 'They are under no pressure to sell' },
  ] as Clue[] };
}
function playerMind(s: Save, d: Deal) {
  const p = s.players[d.playerId], a = age(s, p), w = { role: 0.07, years: 0.018, clause: 0, bonus: 0.8, top: 'wage' }, clues: Clue[] = [], P = p.personality;
  if (P === 'ambitious') { w.clause = 0.045; w.role = 0.09; clues.push({ id: 'exit', text: 'Wants a release clause in case a bigger club calls' }); } if (P === 'loyal') { w.years = 0.035; clues.push({ id: 'years', text: 'Looks for a long stay more than top money' }); } if (P === 'leader' || P === 'professional') { w.role = 0.11; clues.push({ id: 'role', text: 'Playing time matters more than the last few thousand' }); } if (P === 'temperamental') { w.bonus = 1.35; clues.push({ id: 'bonus', text: 'Loves a big signing bonus' }); } if (P === 'relaxed') { w.role = 0.03; clues.push({ id: 'role', text: 'Relaxed about minutes, wants a fair wage' }); }
  clues.push({ id: 'years2', text: `Has ${wantYears(a)} year${wantYears(a) > 1 ? 's' : ''} in mind` }, { id: 'exp', text: `Expects to be ${ROLE_NAME[expectedRole(s, p, s.clubId)].toLowerCase()} here` }); return { ...w, clues };
}
const wantYears = (a: number) => (a < 21 ? 3 : a < 28 ? 4 : a < 31 ? 3 : a < 34 ? 2 : 1);
export const clues = (s: Save, d: Deal): Clue[] => (d.stage === 'club' ? sellerMind(s, d) : playerMind(s, d)).clues;
export const knownClues = (s: Save, d: Deal) => clues(s, d).filter((c) => d.x?.known.includes(c.id));
function learn(s: Save, d: Deal) { const c = clues(s, d).find((x) => !d.x!.known.includes(x.id)); if (c) d.x!.known.push(c.id); }
function worth(s: Save, d: Deal, o: Offer): number { const m = sellerMind(s, d), p = s.players[d.playerId], sw = o.swapPlayerId != null ? s.players[o.swapPlayerId] : null; return o.fee * m.inst[o.instalments - 1] + (o.sellOnPct / 100) * p.value * m.sellOn + (sw ? sw.value * m.swap : 0); }

/** Weekly wage the player has in mind, before bonuses. */
export function wantedWage(s: Save, p: Player, clubId: number): number {
  const c = s.clubs[clubId], a = age(s, p), fair = fairWage(p.ovr, a, c.rep), cur = p.contract?.wage ?? 0, own = p.clubId === clubId, up = p.clubId != null ? c.rep - s.clubs[p.clubId].rep : 0;
  let v = own ? Math.max(fair, Math.min(cur * 1.05, fair * 1.35)) : cur ? Math.max(fair, Math.min(cur * 1.1, fair * 1.7)) : fair * 0.86; v *= up < 0 ? 1 + Math.min(0.35, -up * 0.012) : 1 - Math.min(0.08, up * 0.004);
  if (own) v *= p.personality === 'loyal' ? 0.92 : p.unrest > 40 ? 1.16 : 1; if (p.personality === 'ambitious') v *= 1.06; if (p.pot - p.ovr > 7 && a < 23) v *= 1.12; return nice(v * (0.97 + hash(p.id, 9) * 0.08));
}
/** 1 = exactly what they are after. */
function judge(s: Save, d: Deal, t: Terms): number {
  const p = s.players[d.playerId], m = playerMind(s, d), a = age(s, p), er = ORDER.indexOf(expectedRole(s, p, s.clubId)), gr = ORDER.indexOf(t.role), goals = { ST: 12, RW: 7, LW: 7, AM: 6, CM: 3, DM: 1, CB: 2, RB: 1, LB: 1, GK: 0 }[p.pos];
  const eq = t.wage + (t.signingBonus / (Math.max(1, t.years) * 52)) * m.bonus + (t.goalBonus * goals) / 52; let r = eq / d.x!.ask;
  r += gr < er ? (gr - er) * m.role : Math.min(2, gr - er) * m.role * 0.45; r -= Math.abs(t.years - wantYears(a)) * m.years; if (m.clause) r += t.releaseClause != null && t.releaseClause <= p.value * 2.6 ? m.clause : -m.clause; else if (t.releaseClause != null && t.releaseClause < p.value * 1.4) r += 0.02; return r;
}

// ---- starting talks ----
function newDeal(s: Save, dir: Deal['dir'], p: Player, other: number | null, stage: Deal['stage'], x: Partial<NonNullable<Deal['x']>>, offer: Partial<Offer> = {}): Deal {
  const d: Deal = { id: nid(s), dir, playerId: p.id, otherClubId: other, stage, offer: blankOffer(offer), counter: null, terms: null, counterTerms: null, patience: 100, waitingUntil: null, created: s.day, lines: [], expires: s.day + 28, x: { ask: 0, floor: 0, rounds: 0, known: [], last: 0, ...x } };
  s.deals.unshift(d); if (s.deals.length > 90) s.deals = [...s.deals.filter(active), ...s.deals.filter((q) => !active(q)).slice(0, 60)]; return d;
}
const line = (s: Save, d: Deal, who: 'you' | 'them', text: string) => { d.lines.push({ who, text, day: s.day }); if (d.lines.length > 40) d.lines.shift(); };
function openPlayer(s: Save, d: Deal) {
  const p = s.players[d.playerId], w = wantedWage(s, p, s.clubId), a = age(s, p), er = expectedRole(s, p, s.clubId); d.stage = 'player'; d.waitingUntil = null; d.counter = null; d.patience = Math.max(70, d.patience); d.x = { ...d.x!, ask: w, floor: w * 0.93, rounds: 0, known: [], last: 0 };
  d.counterTerms = { wage: nice(w * 1.14), years: wantYears(a), role: ORDER[Math.min(4, ORDER.indexOf(er) + (p.personality === 'ambitious' ? 1 : 0))], signingBonus: nice(w * 8), goalBonus: ['ST', 'RW', 'LW', 'AM'].includes(p.pos) ? nice(w * 0.12) : 0, releaseClause: p.personality === 'ambitious' ? nice(p.value * 2) : null }; d.terms = { ...d.counterTerms };
  line(s, d, 'them', pick(s, d.dir === 'renewal' ? ['"My client is happy to sit down. Here is what we think is fair."', '"Good that you called before anyone else did. This is our starting point."'] : ['"Thanks for having us. This is what would get it signed today."', '"My client has seen the ground and likes it. Now for the numbers."', '"We have written it down so nobody has to guess."']));
}
/** Open talks for another club's player or a free agent. Returns the deal id, or why not. */
export function startBid(s: Save, playerId: number, loan = false): number | string {
  const p = s.players[playerId]; if (!p) return 'Player not found'; const ex = dealFor(s, playerId); if (ex) return ex.id; if (p.clubId === s.clubId) return 'Already your player'; if (p.academy) return 'The club will not discuss academy players';
  if (clubPlayers(s, s.clubId).length >= SQUAD_MAX) return `Your squad is full (${SQUAD_MAX}). Move someone on first`; const cool = market(s).cool[playerId]; if (cool > s.day) return `They will not talk again until ${fmtDay(cool)}`; const intr = interest(s, p, s.clubId);
  if (market(s).pre.some((x) => x.playerId === playerId)) return 'Already agreed to join a new club in July';
  if (p.clubId == null) { if (loan) return 'Free agents cannot be loaned'; if (intr < 18) return `${p.last} is not interested in joining`; const d = newDeal(s, 'in', p, null, 'player', { free: true }); openPlayer(s, d); return d.id; }
  if (p.loan) return `On loan from ${s.clubs[p.loan.fromClubId].short} until ${fmtDay(p.loan.until)}`;
  const { m } = ymd(s.day), pre = !loan && m <= 6 && contractLeft(s, p) <= 1;
  if (!marketOpen(s)) { if (!pre) return `The window is shut for ${windowInfo(s).days} more days`; if (intr < 24) return `${p.last} is not interested in joining`; const d = newDeal(s, 'in', p, p.clubId, 'player', { pre: true }); openPlayer(s, d); line(s, d, 'them', '"The contract is up in June, so my client can sign with you now and join on 1 July."'); return d.id; }
  if (loan) {
    const rank = clubPlayers(s, p.clubId).filter((q) => q.ovr > p.ovr).length, a = age(s, p); if (p.listed !== 'loan' && (rank < 9 || (rank < 13 && a > 24))) return `${s.clubs[p.clubId].short} need the player this season and will not loan them out`;
    const d = newDeal(s, 'in', p, p.clubId, 'club', { loanAsk: { fee: nice(p.value * (p.listed === 'loan' ? 0.02 : 0.05)), wageShare: p.listed === 'loan' ? 50 : a < 22 ? 60 : 85, option: nice(p.value * 1.22) } }, { loan: true, fee: nice(p.value * 0.03), wageShare: 60 }); return d.id;
  }
  const ask = askPrice(s, p, s.clubId); return newDeal(s, 'in', p, p.clubId, 'club', { ask: nice(ask * 1.1), floor: ask * 0.95 }, { fee: nice(Math.min(p.value, s.clubs[s.clubId].transferBudget)) }).id;
}
export function startRenewal(s: Save, playerId: number): number | string {
  const p = s.players[playerId]; if (!p || p.clubId !== s.clubId || !p.contract) return 'Not your player'; if (p.loan) return 'The player belongs to another club'; const ex = dealFor(s, playerId); if (ex) return ex.id; const cool = market(s).cool[playerId]; if (cool > s.day) return `The agent wants a break until ${fmtDay(cool)}`;
  if (market(s).pre.some((x) => x.playerId === playerId)) return 'Already agreed to join a new club in July'; if (p.unrest > 78 && p.personality !== 'loyal') return `${p.last} wants to leave and will not discuss a new deal`; const d = newDeal(s, 'renewal', p, null, 'player', {}); openPlayer(s, d); return d.id;
}
function fold(s: Save, d: Deal, why: string, cool = 0) { d.stage = 'collapsed'; d.waitingUntil = null; d.counter = null; line(s, d, 'them', why); if (cool) market(s).cool[d.playerId] = s.day + cool; }
export function walkAway(s: Save, dealId: number) { const d = s.deals.find((x) => x.id === dealId); if (!d || !active(d)) return; if (d.dir === 'out') { rejectBid(s, d.id); return; } line(s, d, 'you', 'We are leaving it there.'); d.stage = 'collapsed'; d.waitingUntil = null; market(s).cool[d.playerId] = s.day + (d.dir === 'renewal' ? 14 : 10); }

// ---- costs ----
export interface Cost { now: number; later: number; wage: number; bonus: number; budgetAfter: number; roomAfter: number; season: number }
/** Live figures for the "what it costs" panel. Wage is the weekly change to the bill. */
export function dealCost(s: Save, d: Deal, offer: Offer = d.offer, terms: Terms | null = d.terms): Cost {
  const p = s.players[d.playerId], c = s.clubs[s.clubId], room = wageRoom(s), weeks = Math.max(1, (dayOf(s.season + 1, 6, 30) - s.day) / 7), cur = p.contract?.wage ?? 0, sw = offer.swapPlayerId != null ? s.players[offer.swapPlayerId]?.contract?.wage ?? 0 : 0;
  if (d.dir === 'out') { const now = Math.round(offer.fee / offer.instalments), w = offer.loan ? -(cur * offer.wageShare) / 100 : -cur; return { now: -now, later: -(offer.fee - now), wage: w, bonus: 0, budgetAfter: c.transferBudget + now * KEEP, roomAfter: room - w, season: Math.round(-now + w * weeks) }; }
  const free = d.dir === 'renewal' || d.x?.free || d.x?.pre, fee = free ? 0 : offer.fee, now = Math.round(fee / offer.instalments), w = offer.loan ? (cur * offer.wageShare) / 100 : (terms?.wage ?? wantedWage(s, p, s.clubId)) - (d.dir === 'renewal' ? cur : 0) - sw, bonus = offer.loan ? 0 : terms?.signingBonus ?? 0;
  return { now, later: fee - now, wage: Math.round(w), bonus, budgetAfter: c.transferBudget - now - bonus, roomAfter: room - (d.x?.pre ? 0 : w), season: Math.round(now + bonus + w * weeks) };
}
function blocked(s: Save, d: Deal, o: Offer, t: Terms | null): string | null { const c = dealCost(s, d, o, t); if (c.budgetAfter < 0 && c.now + c.bonus > 0) return `That is ${money(-c.budgetAfter)} over your transfer budget`; if (c.wage > 0 && c.roomAfter < 0) return `That breaks the wage budget by ${money(-c.roomAfter)} a week`; return null; }

// ---- club stage ----
/** Send (or resend) your offer to the other club. Returns an error or null. */
export function sendOffer(s: Save, dealId: number, o: Offer): string | null {
  const d = s.deals.find((x) => x.id === dealId); if (!d || d.stage !== 'club') return 'These talks are over'; if (d.waitingUntil != null) return 'They are still thinking about your last offer'; o = { ...o, fee: Math.max(0, Math.round(o.fee)) };
  if (d.dir === 'out') { d.counter = { ...o }; line(s, d, 'you', `We want ${say(s, o)}.`); bidderReply(s, d); return null; }
  if (!marketOpen(s)) return 'The window is shut'; const sw = o.swapPlayerId != null ? s.players[o.swapPlayerId] : null; if (sw) { if (sw.clubId !== s.clubId || sw.loan) return 'That player is not yours to offer'; const no = clubPlayers(s, s.clubId).length <= SQUAD_MIN ? `The squad cannot drop below ${SQUAD_MIN} players` : sw.pos === 'GK' ? cannotLose(s, sw) : null; if (no) return no; if (interest(s, sw, d.otherClubId!) < 16) return `${sw.last} refuses to go there`; }
  const no = blocked(s, d, o, null); if (no && (dealCost(s, d, o).budgetAfter < 0 || o.loan)) return no;
  d.offer = { ...o }; d.counter = null; line(s, d, 'you', `Our offer: ${say(s, o)}.`); if (nearDeadline(s)) clubReply(s, d); else d.waitingUntil = s.day + int(s, 1, 3); return null;
}
export function say(s: Save, o: Offer): string { const b: string[] = []; if (o.loan) { b.push(o.loanSeasons < 1 ? 'a half-season loan' : 'a season loan'); if (o.fee) b.push(`${money(o.fee)} loan fee`); b.push(`${o.wageShare}% of wages`); if (o.optionFee) b.push(`${o.obligation ? 'obligation' : 'option'} to buy at ${money(o.optionFee)}`); return b.join(', '); } b.push(o.fee ? money(o.fee) : 'no fee'); if (o.instalments > 1) b.push(`over ${o.instalments} years`); if (o.swapPlayerId != null) b.push(`plus ${fullName(s.players[o.swapPlayerId])}`); if (o.sellOnPct) b.push(`with ${o.sellOnPct}% of the next sale`); return b.join(' '); }
/** Take the other club's current counter (or, for bids on your player, their offer). */
export function acceptClub(s: Save, dealId: number): string | null {
  const d = s.deals.find((x) => x.id === dealId); if (!d || d.stage !== 'club') return 'These talks are over'; if (d.dir === 'out') return acceptBid(s, d); if (!d.counter) return 'There is nothing to accept yet'; if (!marketOpen(s)) return 'The window is shut'; const c = dealCost(s, d, d.counter); if (c.budgetAfter < 0) return `That is ${money(-c.budgetAfter)} over your transfer budget`; if (d.counter.loan && c.roomAfter < 0) return 'You do not have the wage room';
  d.offer = { ...d.counter }; line(s, d, 'you', 'Agreed.'); clubYes(s, d); return null;
}
function clubYes(s: Save, d: Deal) {
  const p = s.players[d.playerId], club = s.clubs[d.otherClubId!]; line(s, d, 'them', d.offer.loan ? `${club.short} are happy with that. The player just needs to say yes.` : `${club.short} accept. You have permission to speak to ${p.last}.`); d.expires = s.day + 21;
  if (interest(s, p, s.clubId) < (d.offer.loan ? 8 : 16)) { fold(s, d, `${p.last} has thought about it and does not want the move.`, 60); return; } if (d.offer.loan) { d.stage = 'player'; d.counter = null; d.waitingUntil = null; d.terms = d.counterTerms = null; line(s, d, 'them', pick(s, ['"I want minutes. If I get them here, let us do it."', '"A fresh start sounds good. When is training?"'])); } else openPlayer(s, d);
}
function clubReply(s: Save, d: Deal) {
  const p = s.players[d.playerId], o = d.offer, x = d.x!, club = s.clubs[d.otherClubId!]; d.waitingUntil = null; x.rounds++; learn(s, d); d.expires = s.day + 21;
  if (o.loan) {
    const a = x.loanAsk!, half = o.loanSeasons < 1 ? 0.6 : 1, score = (o.fee - a.fee * half) / Math.max(5e4, p.value * 0.05) + (o.wageShare - a.wageShare) / 40 + (o.obligation && o.optionFee ? 0.5 : 0) - (o.optionFee && o.optionFee < a.option * 0.92 ? 0.8 : 0);
    if (score >= -0.12) { clubYes(s, d); return; } d.patience -= score > -0.7 ? 14 : 30; if (d.patience <= 0) { fold(s, d, `${club.short} have found another loan club.`, 25); return; } a.fee *= 0.93; d.counter = { ...o, fee: nice(Math.max(o.fee, a.fee * half)), wageShare: Math.max(o.wageShare, a.wageShare), optionFee: o.optionFee ? Math.max(o.optionFee, a.option) : null };
    line(s, d, 'them', o.wageShare < a.wageShare ? `"We are not paying our player to play for you. ${a.wageShare}% of the wages, please."` : '"Close. Look at our numbers."'); return;
  }
  const clause = p.contract?.releaseClause; if (clause && o.fee >= clause && o.instalments === 1) { line(s, d, 'them', 'That meets the release clause. We cannot stand in the way.'); clubYes(s, d); return; }
  const w = worth(s, d, o), r = w / x.ask, low = w / Math.max(1, x.floor); if (w >= x.ask || (low >= 1 && chance(s, 0.35 + x.rounds * 0.18))) { clubYes(s, d); return; }
  const stale = x.last && w <= x.last * 1.005; d.patience -= (r > 0.93 ? 7 : r > 0.82 ? 14 : r > 0.65 ? 26 : 46) + (stale ? 14 : 0); x.last = Math.max(x.last, w);
  if (d.patience <= 0) { fold(s, d, pick(s, [`"We have been polite long enough. The player stays at ${club.short}."`, '"This is going nowhere. Please do not ring again this month."']), 35); return; }
  if (r > 0.55) x.ask = Math.max(x.floor, x.ask - (x.ask - Math.max(x.floor, w)) * (0.22 + rnd(s) * 0.2)); const m = sellerMind(s, d), rest = x.ask - (w - o.fee * m.inst[o.instalments - 1]); d.counter = { ...o, fee: nice(Math.max(o.fee, rest / m.inst[o.instalments - 1])) };
  if (clause) d.counter.fee = Math.min(d.counter.fee, clause);
  line(s, d, 'them', r < 0.55 ? pick(s, ['"Is there a digit missing?"', `"You are not shopping for our reserves. ${money(d.counter.fee)}."`]) : r < 0.82 ? pick(s, [`"A long way off. We would sit down for ${money(d.counter.fee)}."`, `"That player is worth more than that to us. Try ${money(d.counter.fee)}."`]) : pick(s, [`"Getting there. ${money(d.counter.fee)} and we shake hands."`, `"Not far apart now. ${say(s, d.counter)}."`]));
}

// ---- player stage ----
export function sendTerms(s: Save, dealId: number, t: Terms): string | null {
  const d = s.deals.find((x) => x.id === dealId); if (!d || d.stage !== 'player' || d.offer.loan) return 'These talks are over'; const p = s.players[d.playerId], no = blocked(s, d, d.offer, t); if (no) return no; if (d.dir === 'renewal' && s.season + t.years < p.contract!.until) return 'The player will not sign a shorter contract than the current one';
  const x = d.x!; d.terms = { ...t }; line(s, d, 'you', `${money(t.wage)} a week, ${t.years} year${t.years > 1 ? 's' : ''}, ${ROLE_NAME[t.role].toLowerCase()}${t.signingBonus ? `, ${money(t.signingBonus)} to sign` : ''}.`); x.rounds++; learn(s, d); const r = judge(s, d, t), mood = (interest(s, p, s.clubId) - 50) / 550 + (d.dir === 'renewal' ? 0.02 : 0);
  if (r + mood >= 0.985) return finish(s, d, t); const stale = x.last && r <= x.last + 0.004; d.patience -= (r > 0.92 ? 9 : r > 0.8 ? 17 : r > 0.62 ? 30 : 50) + (stale ? 12 : 0); x.last = Math.max(x.last, r);
  if (d.patience <= 0) { fold(s, d, d.dir === 'renewal' ? '"My client will think about the future. We are done for now."' : '"My client has other options. Good luck this season."', d.dir === 'renewal' ? 45 : 40); if (d.dir === 'renewal') { p.unrest = clamp(p.unrest + 12, 0, 100); p.morale = clamp(p.morale - 8, 0, 100); } return null; }
  x.ask = Math.max(x.floor, x.ask * (0.985 - rnd(s) * 0.012)); const er = ORDER.indexOf(expectedRole(s, p, s.clubId)), gr = ORDER.indexOf(t.role), c = d.counterTerms!, up = Math.max(1.01, 1.12 - x.rounds * 0.025); d.counterTerms = { wage: nice(Math.max(t.wage, Math.min(c.wage, x.ask * up))), years: Math.abs(t.years - wantYears(age(s, p))) <= 1 ? t.years : wantYears(age(s, p)), role: gr < er ? ORDER[er] : t.role, signingBonus: nice(Math.max(t.signingBonus, c.signingBonus * 0.85)), goalBonus: Math.max(t.goalBonus, Math.round(c.goalBonus * 0.9)), releaseClause: p.personality === 'ambitious' ? t.releaseClause ?? c.releaseClause : t.releaseClause };
  line(s, d, 'them', gr < er - 1 ? '"My client is not coming to sit and watch."' : r < 0.62 ? '"That is less than my client pays the gardener, frankly."' : t.wage < d.counterTerms.wage * 0.93 ? pick(s, [`"The wage needs to be nearer ${money(d.counterTerms.wage)}."`, '"We like the club. We do not like that number."']) : pick(s, ['"Very nearly. A little more and we sign."', '"One more push from you and I can sell it to my client."'])); return null;
}
export function acceptTerms(s: Save, dealId: number): string | null { const d = s.deals.find((x) => x.id === dealId); if (!d || d.stage !== 'player') return 'These talks are over'; if (d.offer.loan) return finish(s, d, null); if (!d.counterTerms) return 'There is nothing to accept yet'; const no = blocked(s, d, d.offer, d.counterTerms); if (no) return no; d.terms = { ...d.counterTerms }; line(s, d, 'you', 'Deal. Where do we sign?'); return finish(s, d, d.terms); }
const loanEnd = (s: Save, o: Offer) => { const { m } = ymd(s.day); return o.loanSeasons < 1 && m >= 7 ? dayOf(s.season + 1, 1, 3) : dayOf(s.season + 1, 6, 30); };
function finish(s: Save, d: Deal, t: Terms | null): string | null {
  const p = s.players[d.playerId], no = blocked(s, d, d.offer, t); if (no) return no;
  if (d.dir === 'renewal') { const c = p.contract!; p.contract = { ...c, wage: t!.wage, until: s.season + t!.years, role: t!.role, releaseClause: t!.releaseClause, signingBonus: t!.signingBonus, goalBonus: t!.goalBonus }; if (t!.signingBonus) { post(s, 'bonus', -t!.signingBonus, `${fullName(p)}, new contract`); s.clubs[s.clubId].transferBudget = Math.max(0, s.clubs[s.clubId].transferBudget - t!.signingBonus); } p.morale = clamp(p.morale + 12, 0, 100); p.unrest = Math.max(0, p.unrest - 40); p.value = calcValue(p, s.day, s.season); postNews(s, { headline: `${p.last} commits to ${s.clubs[s.clubId].short}`, body: `${fullName(p)} has signed until June ${p.contract.until}.`, kind: 'transfer', playerId: p.id, clubId: s.clubId }); }
  else if (d.x?.pre) { market(s).pre.push({ playerId: p.id, terms: t!, toClubId: s.clubId }); postNews(s, { headline: `${p.last} agrees to join ${s.clubs[s.clubId].short}`, body: `${fullName(p)} will arrive on a free transfer in July.`, kind: 'transfer', playerId: p.id, clubId: s.clubId, big: true }); }
  else {
    if (p.clubId != null && !marketOpen(s)) return 'The window is shut'; if (clubPlayers(s, s.clubId).length - (d.offer.swapPlayerId != null ? 1 : 0) >= SQUAD_MAX) return `Your squad is full (${SQUAD_MAX})`; const o = d.offer, seller = p.clubId;
    if (o.loan) movePlayer(s, p.id, s.clubId, o.fee, { loan: { until: loanEnd(s, o), wageShare: o.wageShare, optionFee: o.optionFee, obligation: o.obligation } });
    else { movePlayer(s, p.id, s.clubId, d.x?.free ? 0 : o.fee, { terms: t!, sellOnPct: o.sellOnPct, instalments: o.instalments }); if (t!.signingBonus) s.clubs[s.clubId].transferBudget = Math.max(0, s.clubs[s.clubId].transferBudget - t!.signingBonus); }
    if (o.swapPlayerId != null && seller != null && s.players[o.swapPlayerId]?.clubId === s.clubId) movePlayer(s, o.swapPlayerId, seller, 0, { keepTerms: true });
  }
  if (t && (t.role === 'star' || t.role === 'starter') && !d.x?.pre) makePromise(s, p.id, 'playing-time');
  d.stage = 'done'; d.waitingUntil = null; if (d.dir === 'renewal') market(s).cool[d.playerId] = s.day + 150; line(s, d, 'them', d.dir === 'renewal' ? '"Signed and staying. Good news for everyone."' : d.x?.pre ? '"See you on the first of July."' : '"Pleasure. See you at training in the morning."'); return null;
}

// ---- loans you hold ----
/** Use an option to buy: opens contract talks with the fee already agreed. */
export function useOption(s: Save, playerId: number): number | string { const p = s.players[playerId]; if (!p.loan || p.clubId !== s.clubId || !p.loan.optionFee) return 'There is no option to use'; const ex = dealFor(s, playerId); if (ex) return ex.id; if (p.loan.optionFee > s.clubs[s.clubId].transferBudget) return `You need ${money(p.loan.optionFee)} in the transfer budget`; const d = newDeal(s, 'in', p, p.loan.fromClubId, 'player', { option: true }, { fee: p.loan.optionFee }); d.x!.option = true; openPlayer(s, d); d.x!.option = true; return d.id; }
export function endLoan(s: Save, playerId: number): string | null { const p = s.players[playerId]; if (!p.loan) return 'This player is not on loan'; const mine = p.loan.fromClubId === s.clubId; if (!mine && p.clubId !== s.clubId) return 'Not your loan'; if (!marketOpen(s)) return 'Loans can only be cut short while the window is open'; if (mine && clubPlayers(s, s.clubId).length >= SQUAD_MAX) return 'Your squad is full'; if (!mine) { const no = cannotLose(s, p); if (no) return no; } returnLoan(s, p); return null; }

// ---- bids for the user's players ----
/** Clubs that would buy this player today, best fit first. */
export function interestedClubs(s: Save, p: Player, n = 5): Club[] {
  const ask = p.value * 0.7, w = p.contract?.wage ?? 0; if (p.loan) return [];
  return Object.values(s.clubs).filter((c) => c.id !== p.clubId && Math.abs(p.ovr - levelOf(c) - 1) < 6.5 && c.transferBudget > ask).map((c) => { const same = clubPlayers(s, c.id).filter((q) => q.pos === p.pos), better = same.filter((q) => q.ovr >= p.ovr).length; return { c, v: 10 - better * 5 - Math.abs(p.ovr - levelOf(c) - 1) + (interest(s, p, c.id) - 50) / 8 + hash(p.id + c.id, s.season) * 5 + (w > c.wageBudget * 0.12 ? -6 : 0) }; }).filter((x) => x.v > 2).sort((a, b) => b.v - a.v).slice(0, n).map((x) => x.c);
}
function bidFor(s: Save, p: Player, loan = false): boolean {
  if (dealFor(s, p.id) || p.academy || p.loan) return false;
  if (loan) { const c = pick(s, Object.values(s.clubs).filter((q) => q.id !== s.clubId && Math.abs(levelOf(q) - p.ovr) < 6)); if (!c || clubPlayers(s, c.id).length > 29) return false; const o = blankOffer({ loan: true, fee: chance(s, 0.4) ? nice(p.value * 0.03) : 0, wageShare: pick(s, [50, 60, 75, 100]), optionFee: chance(s, 0.3) ? nice(p.value * (1 + rnd(s) * 0.3)) : null }); const d = newDeal(s, 'out', p, c.id, 'club', { ask: o.fee * 1.5 + p.value * 0.01, floor: Math.min(100, o.wageShare + 25) }, o); bidMail(s, d); return true; }
  const cs = interestedClubs(s, p, 4); if (!cs.length) return false; const c = pick(s, cs), ask = askPrice(s, p, c.id), max = Math.min(c.transferBudget, ask * (0.88 + rnd(s) * 0.3)), clause = p.contract?.releaseClause;
  if (clause && max >= clause && chance(s, 0.5)) { const d = newDeal(s, 'out', p, c.id, 'club', { ask: clause, floor: clause, clause: true }, { fee: clause }); bidMail(s, d); return true; }
  const inst = (chance(s, 0.25) ? 2 : 1) as 1 | 2, d = newDeal(s, 'out', p, c.id, 'club', { ask: max, floor: max }, { fee: nice(max * (0.72 + rnd(s) * 0.17)), instalments: inst }); bidMail(s, d); return true;
}
function bidMail(s: Save, d: Deal) {
  const p = s.players[d.playerId], c = s.clubs[d.otherClubId!]; line(s, d, 'them', d.x!.clause ? `We are paying the ${money(d.offer.fee)} release clause.` : `We would like ${p.last}. We can offer ${say(s, d.offer)}.`); d.expires = s.day + 7;
  sendMail(s, { from: c.name, tag: 'transfer', subject: `${d.x!.clause ? 'Release clause met' : d.offer.loan ? 'Loan enquiry' : 'Bid'} for ${p.last}`, body: `${c.name} ${d.x!.clause ? `have met the release clause of ${money(d.offer.fee)}. You cannot turn it down, only offer a new contract before terms are agreed.` : `offer ${say(s, d.offer)} for ${fullName(p)}. Your staff put the value at ${money(p.value)}.`} The offer stands until ${fmtDay(d.expires)}.`, playerId: p.id, clubId: c.id, dealId: d.id, stop: true, actions: d.x!.clause ? [{ id: 'deal.accept', label: 'Let them go' }] : [{ id: 'deal.accept', label: 'Accept' }, { id: 'deal.talk', label: 'Negotiate' }, { id: 'deal.reject', label: 'Reject' }] });
}
const settleMail = (s: Save, d: Deal, text: string) => { for (const m of s.mail) if (m.dealId === d.id && !m.answered && m.actions?.length) { m.answered = text; m.read = true; } };
function acceptBid(s: Save, d: Deal): string | null {
  const p = s.players[d.playerId], c = s.clubs[d.otherClubId!], o = d.offer; if (!marketOpen(s)) return 'The window is shut'; if (p.clubId !== s.clubId) return 'No longer your player'; const no = cannotLose(s, p); if (no) return no;
  if (interest(s, p, c.id) < 14 && !d.x!.clause) { fold(s, d, `${p.last} turned the move down. The player wants to stay.`); p.morale = clamp(p.morale - 4, 0, 100); settleMail(s, d, 'The player said no'); return null; }
  line(s, d, 'you', 'We accept.'); line(s, d, 'them', '"Thank you. We will take it from here."'); d.stage = 'done'; settleMail(s, d, 'Accepted');
  if (o.loan) movePlayer(s, p.id, c.id, o.fee, { loan: { until: loanEnd(s, o), wageShare: o.wageShare, optionFee: o.optionFee, obligation: o.obligation } }); else movePlayer(s, p.id, c.id, o.fee, { sellOnPct: o.sellOnPct, instalments: o.instalments }); return null;
}
export function rejectBid(s: Save, dealId: number) {
  const d = s.deals.find((x) => x.id === dealId); if (!d || d.dir !== 'out' || d.stage !== 'club') return; if (d.x!.clause) { acceptBid(s, d); return; } const p = s.players[d.playerId], c = s.clubs[d.otherClubId!]; d.stage = 'collapsed'; line(s, d, 'you', 'The player is staying with us.'); settleMail(s, d, 'Rejected'); market(s).cool[p.id] = Math.max(market(s).cool[p.id] ?? 0, 0);
  const up = c.rep - s.clubs[s.clubId].rep, dream = up * (p.personality === 'ambitious' ? 1.6 : p.personality === 'loyal' ? 0.4 : 1); if (!d.offer.loan && dream > 9 && d.offer.fee >= p.value * 0.85) { p.unrest = clamp(p.unrest + Math.min(38, dream * 1.4), 0, 100); p.morale = clamp(p.morale - 12, 0, 100); sendMail(s, { from: `${fullName(p)}'s agent`, tag: 'squad', subject: `${p.last} is upset about ${c.short}`, body: `${p.last} saw ${c.name} as the move of a lifetime and is unhappy that you turned them away.`, playerId: p.id }); }
}
function bidderReply(s: Save, d: Deal) {
  const p = s.players[d.playerId], want = d.counter!, x = d.x!; x.rounds++; learn(s, d); d.expires = s.day + 7;
  if (d.offer.loan) { const over = (want.fee - x.ask) / Math.max(5e4, p.value * 0.04) + (want.wageShare - x.floor) / 30 + (want.optionFee && d.offer.optionFee == null ? 0.2 : 0); if (over <= 0.05) { d.offer = { ...want }; d.counter = null; line(s, d, 'them', `"Fine by us: ${say(s, d.offer)}. Your call."`); return; } d.patience -= over > 1 ? 45 : 24; if (d.patience <= 0) { d.stage = 'collapsed'; line(s, d, 'them', '"We will look elsewhere."'); settleMail(s, d, 'They walked away'); return; } d.offer = { ...d.offer, wageShare: Math.min(x.floor, d.offer.wageShare + 10), fee: nice(Math.min(x.ask, d.offer.fee * 1.2 + p.value * 0.003)) }; d.counter = null; line(s, d, 'them', `"The best we can do is ${say(s, d.offer)}."`); return; }
  const w = want.fee * [1, 0.95, 0.9][want.instalments - 1] + (want.sellOnPct / 100) * p.value * 0.5, r = w / x.ask;
  if (r <= 1) { d.offer = { ...want }; d.counter = null; line(s, d, 'them', `"${say(s, d.offer)}. We can do that. Yes or no?"`); return; } d.patience -= r < 1.08 ? 12 : r < 1.25 ? 26 : r < 1.6 ? 42 : 70; if (d.patience <= 0) { d.stage = 'collapsed'; line(s, d, 'them', pick(s, ['"Too rich for us. We are out."', '"At that price we would rather train our own."'])); settleMail(s, d, 'They walked away'); return; }
  d.offer = { ...d.offer, fee: nice(Math.min(x.ask, d.offer.fee + (x.ask - d.offer.fee) * (0.35 + rnd(s) * 0.25))), instalments: want.instalments, sellOnPct: Math.min(want.sellOnPct, 10) }; d.counter = null; line(s, d, 'them', pick(s, [`"We can stretch to ${say(s, d.offer)}."`, `"Our board will go to ${say(s, d.offer)}, not further today."`]));
}
/** Ask around for a buyer. Interested clubs bid at once; returns how many did. */
export function offerAround(s: Save, playerId: number, loan = false): number | string { const p = s.players[playerId]; if (!marketOpen(s)) return 'The window is shut'; if (dealFor(s, playerId)) return 'There are already talks about this player'; const cool = market(s).cool[-playerId]; if (cool > s.day) return `Clubs have just been asked. Try again after ${fmtDay(cool)}`; market(s).cool[-playerId] = s.day + 7; setListed(s, playerId, loan ? 'loan' : 'transfer'); return bidFor(s, p, loan) ? 1 : 0; }

onMail('deal.accept', (s, m) => { const d = s.deals.find((x) => x.id === m.dealId); if (!d || d.stage !== 'club') return 'The offer is no longer on the table'; const e = acceptBid(s, d); if (e) return e; return (d.stage as string) === 'done' ? 'Accepted' : 'The player said no'; });
onMail('deal.reject', (s, m) => { rejectBid(s, m.dealId!); return 'Rejected'; });
onMail('deal.talk', () => 'Talks are open. Find them under Transfers, Talks');

// ---- daily life ----
export function dailyTransfers(s: Save) {
  const m = market(s), { m: mon, d: dom } = ymd(s.day), open = windowOpen(s);
  if (m.payments.length) { const due = m.payments.filter((x) => x.day <= s.day); if (due.length) { m.payments = m.payments.filter((x) => x.day > s.day); for (const x of due) pay(s, x.from, x.to, x.amount, x.note); } }
  for (const id of m.watch) s.scouted[id] = Math.min(100, Math.max(s.scouted[id] ?? 0, s.players[id] ? knowledge(s, s.players[id]) : 0) + 6);
  if (s.deals.length) for (const d of s.deals) {
    if (!active(d)) continue; const p = s.players[d.playerId], mine = d.dir !== 'in'; if (!p || (mine ? p.clubId !== s.clubId : d.x?.free ? p.clubId != null : d.x?.option ? p.clubId !== s.clubId : p.clubId !== d.otherClubId)) { fold(s, d, 'The player has already moved on.'); continue; }
    if (!d.x?.free && !d.x?.pre && d.dir !== 'renewal' && !marketOpen(s)) { fold(s, d, 'The window has shut. The paperwork did not make it.'); settleMail(s, d, 'The window shut'); continue; }
    if (d.waitingUntil != null && s.day >= d.waitingUntil) { clubReply(s, d); const c = s.clubs[d.otherClubId!], st = d.stage as Deal['stage']; sendMail(s, { from: c.name, tag: 'transfer', subject: st === 'player' ? `${c.short} accept your offer for ${p.last}` : st === 'collapsed' ? `${c.short} end talks over ${p.last}` : `${c.short} reply on ${p.last}`, body: d.lines.slice(-2).filter((l) => l.who === 'them').map((l) => l.text).join(' ') + (st === 'club' ? ' The table is open whenever you are ready.' : ''), playerId: p.id, clubId: c.id, dealId: d.id, stop: true }); }
    else if (d.waitingUntil == null && s.day > d.expires) { if (d.x?.clause) { acceptBid(s, d); if (active(d)) d.stage = 'collapsed'; } else { d.stage = 'collapsed'; line(s, d, 'them', d.dir === 'out' ? 'The offer has lapsed.' : 'They stopped waiting for a reply.'); settleMail(s, d, 'The offer lapsed'); } }
  }
  if (!s.day || !s.clubId) return;
  if (dom === 3 && mon === 1) for (const p of Object.values(s.players)) if (p.loan && p.loan.until <= s.day) returnLoan(s, p);
  if (open) { userBids(s); aiMarket(s); } else if (weekday(s.day) === 1 && s.day % 14 < 7) topUp(s);
  if (dom === 1) { if ([10, 11, 12, 1, 2, 3].includes(mon)) aiRenewals(s, 0.16); if ([1, 4, 6].includes(mon)) warnContracts(s, mon); if (mon === 7) { topUp(s); } }
  if (weekday(s.day) === 1) { aiListings(s); shortlistAlerts(s); }
}
function warnContracts(s: Save, mon: number) {
  const out = clubPlayers(s, s.clubId).filter((p) => !p.loan && contractLeft(s, p) <= 1 && !market(s).pre.some((x) => x.playerId === p.id)).sort((a, b) => b.value - a.value); if (!out.length) return;
  sendMail(s, { from: 'Club secretary', tag: 'squad', subject: `${out.length} contract${out.length > 1 ? 's' : ''} end${out.length > 1 ? '' : 's'} on 30 June`, body: `${mon === 1 ? 'From today these players can agree to join other clubs for nothing in the summer.' : mon === 4 ? 'Three months left to sort these out.' : 'Last call. Anyone not signed this month leaves for free.'} ${out.slice(0, 12).map((p) => `${fullName(p)} (${p.pos}, ${Math.round(p.ovr)})`).join(', ')}. You can open talks from Transfers, Sell or from each player's profile.`, playerId: out[0].id, stop: true });
}
function shortlistAlerts(s: Save) { const news = s.transfers.filter((t) => t.day > s.day - 7 && s.shortlist.includes(t.playerId) && t.to !== s.clubId); for (const t of news) sendMail(s, { from: 'Chief scout', tag: 'transfer', subject: `${s.players[t.playerId]?.last ?? t.name} has moved`, body: `${t.name} from your shortlist has joined ${t.to != null ? s.clubs[t.to].name : 'the free agent list'}${t.fee ? ` for ${money(t.fee)}` : ''}${t.loan ? ' on loan' : ''}.`, playerId: t.playerId }); }
function userBids(s: Save) {
  if (s.deals.filter((d) => d.dir === 'out' && active(d)).length >= 4) return; const sq = clubPlayers(s, s.clubId).filter((p) => !p.loan && !market(s).pre.some((x) => x.playerId === p.id)), late = nearDeadline(s) ? 2.2 : 1;
  for (const p of sq) if (p.listed !== 'none' && chance(s, (p.askingPrice && p.askingPrice > p.value * 1.5 ? 0.02 : 0.11) * late)) { bidFor(s, p, p.listed === 'loan'); return; }
  if (chance(s, 0.055 * late) && sq.length > 18) { const c = [...sq].filter((p) => p.listed === 'none' && !s.deals.some((d) => d.playerId === p.id && d.dir === 'out' && s.day - d.created < 40)).sort((a, b) => b.value * (0.4 + rnd(s)) - a.value * (0.4 + rnd(s))).slice(0, 5); if (c.length) bidFor(s, pick(s, c)); }
}

// ---- the other clubs ----
const NEED: Record<Pos, number> = { GK: 2, RB: 2, CB: 4, LB: 2, DM: 2, CM: 3, AM: 2, RW: 2, LW: 2, ST: 3 };
const POSL = Object.keys(NEED) as Pos[];
/** Position this club most wants to strengthen. */
function weakSpot(s: Save, c: Club): { pos: Pos; bar: number; short: boolean } { const sq = clubPlayers(s, c.id), lvl = levelOf(c); let best: { pos: Pos; bar: number; short: boolean } = { pos: 'CM', bar: lvl, short: false }, bs = -99; for (const pos of POSL) { const a = sq.filter((p) => p.pos === pos).sort((x, y) => y.ovr - x.ovr), top = a.slice(0, ['CB', 'CM', 'ST'].includes(pos) ? 2 : 1), av = top.length ? top.reduce((t, p) => t + p.ovr, 0) / top.length : lvl - 12, v = (lvl - av) * 1.1 + (NEED[pos] - a.length) * 3.5 + rnd(s) * 5; if (v > bs) { bs = v; best = { pos, bar: av, short: a.length < NEED[pos] }; } } return best; }
function aiMarket(s: Save) {
  const info = windowInfo(s), summer = ymd(s.day).m >= 7, busy = new Set(activeDeals(s).map((d) => d.playerId)); for (const x of market(s).pre) busy.add(x.playerId);
  const n = poisson(s, info.days <= 1 ? 26 : info.days <= 6 ? 13 : summer ? 8.5 : 4.5); if (!n) return; const clubs = Object.values(s.clubs).filter((c) => c.id !== s.clubId), all = Object.values(s.players).filter((p) => !p.academy && !p.loan && p.clubId !== s.clubId && !busy.has(p.id)), byPos = new Map<Pos, Player[]>(); for (const p of all) { const a = byPos.get(p.pos); a ? a.push(p) : byPos.set(p.pos, [p]); }
  const moved = new Set(s.transfers.filter((t) => t.day > s.day - 200).map((t) => t.playerId));
  for (let i = 0; i < n; i++) {
    const c = pick(s, clubs), size = clubPlayers(s, c.id).length; if (size >= 28) { const spare = clubPlayers(s, c.id).filter((p) => !p.loan && p.pos !== 'GK').sort((a, b) => a.ovr - b.ovr)[0]; if (spare) loanOrShed(s, c, spare); continue; }
    if (chance(s, 0.2)) { const kid = clubPlayers(s, c.id).filter((p) => !p.loan && p.pos !== 'GK' && !busy.has(p.id) && age(s, p) <= 22 && p.pot > p.ovr + 4 && !moved.has(p.id)).sort((a, b) => a.ovr - b.ovr)[0]; if (kid && size > 22) { loanOrShed(s, c, kid); moved.add(kid.id); } continue; }
    const w = weakSpot(s, c), lvl = levelOf(c), pool = byPos.get(w.pos) ?? []; let best: Player | null = null, bv = -1e9, bf = 0;
    for (let k = 0; k < 70 && pool.length; k++) {
      const p = pick(s, pool); if (moved.has(p.id) || p.clubId === c.id || p.ovr < Math.min(w.bar - 1, lvl - 3) || p.ovr > lvl + 8) continue; const own = p.clubId != null ? s.clubs[p.clubId] : null; if (own) { const sq = clubPlayers(s, own.id); if (sq.length < 20 || sq.filter((q) => q.pos === p.pos).length < 2 + (p.pos === 'GK' ? 1 : 0)) continue; if (own.rep > c.rep + 12 && sq.filter((q) => q.ovr > p.ovr).length < 11) continue; }
      const fee = own ? askPrice(s, p, c.id) * (0.9 + rnd(s) * 0.12) : 0; if (fee > c.transferBudget * 0.8 || (fee > c.balance + c.transferBudget * 0.5 && fee > 1e6)) continue; const a = age(s, p), v = p.ovr - w.bar + (p.pot - p.ovr) * (a < 24 ? 0.35 : 0) - Math.max(0, a - 29) * 0.9 - (fee / Math.max(1e6, c.transferBudget)) * 5 + interest(s, p, c.id) / 14; if (v > bv && interest(s, p, c.id) >= 30) { bv = v; best = p; bf = fee; }
    }
    if (best && bv > 1.5) { movePlayer(s, best.id, c.id, nice(bf)); moved.add(best.id); byPos.set(w.pos, pool.filter((p) => p !== best)); }
  }
}
/** Other clubs put surplus players up for sale and blocked youngsters up for loan. Steady through a season, so a listing does not flicker. */
function aiListings(s: Save) {
  for (const k in s.clubs) { const c = s.clubs[k]; if (c.id === s.clubId) continue; const sq = [...clubPlayers(s, c.id)].sort((a, b) => b.ovr - a.ovr), seen: Partial<Record<Pos, number>> = {};
    sq.forEach((p, rank) => { const at = (seen[p.pos] = (seen[p.pos] ?? 0) + 1); if (p.loan) return; const a = age(s, p), h = hash(p.id, s.season), spare = at > NEED[p.pos]; p.askingPrice = null;
      p.listed = a <= 22 && p.pot > p.ovr + 4 && rank >= 13 && h < 0.6 ? 'loan' : (a > 22 && rank >= 14 && (spare || rank >= 19) && h < 0.5) || (rank < 14 && a > 25 && h > 0.975) || p.unrest > 70 ? 'transfer' : 'none'; }); }
}
function loanOrShed(s: Save, c: Club, p: Player) { if (age(s, p) <= 22 && p.pot > p.ovr + 4) { const to = Object.values(s.clubs).filter((q) => q.id !== s.clubId && q.id !== c.id && Math.abs(levelOf(q) - p.ovr) < 5 && clubPlayers(s, q.id).length < 26); if (to.length) { movePlayer(s, p.id, pick(s, to).id, 0, { loan: { until: dayOf(s.season + 1, 6, 30), wageShare: 60, optionFee: null }, quiet: true }); return; } if (clubPlayers(s, c.id).length < 28) return; } movePlayer(s, p.id, null, 0, { quiet: true }); }
/** Keep every other squad between 21 and 30 players, with at least two keepers. */
function topUp(s: Save) {
  const free = Object.values(s.players).filter((p) => p.clubId == null && !dealFor(s, p.id)).sort((a, b) => b.ovr - a.ovr), taken = new Set<number>();
  for (const k in s.clubs) { const c = s.clubs[k]; if (c.id === s.clubId) continue; const lvl = levelOf(c); let guard = 0; const sq = () => clubPlayers(s, c.id), gks = () => sq().filter((p) => p.pos === 'GK').length;
    while ((sq().length < 21 || gks() < 2) && guard++ < 24) { const pos = gks() < 2 ? 'GK' : weakSpot(s, c).pos, p = free.find((q) => !taken.has(q.id) && q.pos === pos && q.ovr <= lvl + 5 && q.ovr >= lvl - 8); if (p) { taken.add(p.id); movePlayer(s, p.id, c.id, 0, { quiet: true }); } else { const y = genPlayer(s, s.day, { pos, ovr: Math.round(clamp(lvl - 5 + (rnd(s) - 0.5) * 6, 38, 82)), age: int(s, 18, 22), nat: randomNat(s, c.nation, 0.75) }); s.players[y.id] = y; y.clubId = c.id; y.contract = defaultTerms(s, y, c.id); touchSquads(); y.squadNo = freeNumber(s, c.id, pos); y.value = calcValue(y, s.day, s.season); } }
    guard = 0; while (sq().length > 30 && guard++ < 12) { const x = sq().filter((p) => !p.loan && (p.pos !== 'GK' || gks() > 2)).sort((a, b) => a.ovr + (a.pot - a.ovr) * 0.4 - (b.ovr + (b.pot - b.ovr) * 0.4))[0]; if (!x) break; movePlayer(s, x.id, null, 0, { quiet: true }); } }
}
function aiRenewals(s: Save, p0: number) { const busy = new Set(market(s).pre.map((x) => x.playerId)); for (const k in s.players) { const p = s.players[k]; if (!p.contract || p.clubId == null || p.academy || p.loan || p.clubId === s.clubId || busy.has(p.id) || contractLeft(s, p) > 1) continue; const c = s.clubs[p.clubId]; if (p.ovr >= levelOf(c) - 3 && age(s, p) < 34 && !dealFor(s, p.id) && chance(s, p0)) aiExtend(s, p, c); } }
function aiExtend(s: Save, p: Player, c: Club) { const a = age(s, p); p.contract = { ...p.contract!, wage: nice(Math.max(p.contract!.wage * 0.9, fairWage(p.ovr, a, c.rep) * (0.9 + rnd(s) * 0.2))), until: Math.max(p.contract!.until, s.season + 1 + (a > 31 ? int(s, 1, 2) : int(s, 2, 4))), role: expectedRole(s, p, c.id) }; }

// ---- 30 June ----
export function seasonContracts(s: Save) {
  const m = market(s), all = Object.values(s.players), me = s.clubs[s.clubId], gone: string[] = [];
  for (const p of all) if (p.loan) { const l = p.loan, at = p.clubId!, pre = m.pre.find((x) => x.playerId === p.id); if (l.obligation && l.optionFee && !pre) { p.clubId = l.fromClubId; p.loan = null; touchSquads(); movePlayer(s, p.id, at, l.optionFee); if (at === s.clubId) sendMail(s, { from: 'Club secretary', tag: 'transfer', subject: `${p.last} is ours`, body: `The obligation to buy ${fullName(p)} has gone through for ${money(l.optionFee)}.`, playerId: p.id }); } else returnLoan(s, p); }
  for (const x of m.pre) { const p = s.players[x.playerId]; if (!p) continue; const c = s.clubs[x.toClubId]; movePlayer(s, p.id, c.id, 0, { terms: { ...x.terms, years: x.terms.years + 1 } }); if (x.terms.signingBonus && c.id === s.clubId) c.transferBudget = Math.max(0, c.transferBudget - x.terms.signingBonus); if (c.id === s.clubId) sendMail(s, { from: 'Player liaison', tag: 'transfer', subject: `${p.last} has arrived`, body: `${fullName(p)} joins on a free transfer, as agreed in the winter.`, playerId: p.id }); } m.pre = [];
  for (const p of all) { if (!p.contract || p.clubId == null || p.academy || contractLeft(s, p) > 1) continue; const c = s.clubs[p.clubId];
    if (c === me) { if (clubPlayers(s, me.id).length <= SQUAD_MIN || (p.pos === 'GK' && clubPlayers(s, me.id).filter((q) => q.pos === 'GK').length <= 2)) { p.contract.until = s.season + 2; p.contract.wage = nice(p.contract.wage * 1.1); sendMail(s, { from: 'Club secretary', tag: 'squad', subject: `${p.last} kept on for a year`, body: `We had too few players to let ${fullName(p)} go, so the club used a one-year extension at ${money(p.contract.wage)} a week.`, playerId: p.id }); } else { gone.push(fullName(p)); movePlayer(s, p.id, null, 0, { quiet: true }); } continue; }
    const a = age(s, p), good = p.ovr - levelOf(c), keep = a >= 36 ? 0.15 : good > 3 ? 0.72 : good > -4 ? 0.8 : a < 22 ? 0.7 : 0.3; if (chance(s, keep)) aiExtend(s, p, c); else movePlayer(s, p.id, null, 0, { quiet: true }); }
  if (gone.length) sendMail(s, { from: 'Club secretary', tag: 'squad', subject: `${gone.length} player${gone.length > 1 ? 's' : ''} left on free transfers`, body: `Their contracts ran out on 30 June: ${gone.join(', ')}.` });
  for (const k in s.clubs) { const c = s.clubs[k]; if (c === me) continue; const base = Math.pow(c.rep / 100, 5) * 260e6 + 1.5e6; c.balance = Math.round(c.balance * 0.35 + base * 0.65); c.transferBudget = nice((Math.pow(c.rep / 100, 5.2) * 150e6 + 4e5) * (0.75 + rnd(s) * 0.6) + clamp(c.balance - base, 0, base) * 0.3); c.wageBudget = nice(wageBill(s, c.id) * 1.12); }
  // trim the free agent list; safe here because this season's fixtures are about to be cleared
  const free = Object.values(s.players).filter((p) => p.clubId == null && !s.shortlist.includes(p.id)).sort((a, b) => b.ovr - Math.max(0, age(s, b) - 30) * 3 - (a.ovr - Math.max(0, age(s, a) - 30) * 3)); for (const p of free.slice(170)) delete s.players[p.id];
  m.cool = {}; s.shortlist = s.shortlist.filter((id) => s.players[id]); m.watch = m.watch.filter((id) => s.players[id]); s.deals = s.deals.filter((d) => s.players[d.playerId] && !active(d)).slice(0, 60); for (const k in s.scouted) if (!s.players[k]) delete s.scouted[k]; touchSquads(); moves++;
}
/** Money still to be paid or received in instalments. */
export const duePayments = (s: Save) => market(s).payments.filter((x) => x.from === s.clubId || x.to === s.clubId).sort((a, b) => a.day - b.day);
export { windows };
