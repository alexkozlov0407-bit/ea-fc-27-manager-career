import type { Club, Fixture, LedgerEntry, Player, Save, Staff, StaffDept } from './types';
import { academySquad, clubPlayers, fairWage } from './ratings';
import { genStaff, randomNat } from './world';
import { sendMail } from './inbox';
import { clamp, fmtDay, int, money, nice, pick, rnd, sum } from './util';

export type Facility = 'training' | 'youth' | 'medical' | 'stadium';
export interface Project { kind: Facility; to: number; started: number; done: number; instalment: number; left: number; seats: number }
export interface OfficeState {
  projects: Project[]; balances: [number, number][]; // [day, balance] weekly
  trust: { day: number; delta: number; reason: string }[]; mood: { day: number; delta: number; reason: string }[];
  asks: number; lastAsk: number; warned: number; expected: number;
  vacancies: { clubId: number; day: number; applied: boolean }[]; stints: { clubId: number; from: number; to: number | null; why: string }[];
}
declare module './types' { interface Save { office?: OfficeState } }
export const office = (s: Save): OfficeState => (s.office ??= { projects: [], balances: [[s.day, s.clubs[s.clubId].balance]], trust: [], mood: [], asks: 0, lastAsk: -999, warned: -999, expected: 8, vacancies: [], stints: [{ clubId: s.clubId, from: s.day, to: null, why: '' }] });
const me = (s: Save) => s.clubs[s.clubId];

/** The only way to move the user's money: updates the club balance and the ledger. Positive = income. */
export function post(s: Save, kind: LedgerEntry['kind'], amount: number, note: string) { if (!amount) return; amount = Math.round(amount); s.clubs[s.clubId].balance += amount; s.ledger.unshift({ day: s.day, kind, amount, note }); if (s.ledger.length > 600) s.ledger.length = 600; }

// ---- what a club of this size earns ----
const typicalWages = (rep: number) => 25 * fairWage(42 + rep * 0.42 - 1.2, 26, rep); // per week
export const fairTicket = (c: Club) => Math.round(12 + c.rep * 0.42);
const typicalGate = (c: Club) => (c.capacity * 0.86 * fairTicket(c) * 18) / 52; // per week, about 18 home games
const upkeepOf = (c: Club) => 2500 * sum(Object.values(c.facilities)) * (0.5 + c.rep / 100) + c.capacity * 0.9;
/** Weekly commercial income. Set so that a club paying normal wages roughly breaks even before prize money. */
export function commercial(c: Club, mood = 60) { const need = typicalWages(c.rep) * 1.02 + upkeepOf(c) + 22000 - typicalGate(c), base = Math.max(typicalWages(c.rep) * 0.22, need); return { tv: nice(base * 0.52), sponsor: nice(base * 0.33), merch: nice(base * 0.15 * (0.6 + mood / 150)) }; }
/** What this club pays for a player each week, after loan shares. */
export const wageCost = (s: Save, p: Player, clubId = s.clubId) => (!p.contract ? 0 : p.loan ? (p.clubId === clubId ? p.contract.wage * p.loan.wageShare / 100 : p.loan.fromClubId === clubId ? p.contract.wage * (1 - p.loan.wageShare / 100) : 0) : p.clubId === clubId && !p.academy ? p.contract.wage : 0);
export const playerWages = (s: Save) => Object.values(s.players).reduce((n, p) => n + wageCost(s, p), 0);
export const staffWages = (s: Save) => sum(me(s).staff.map((x) => x.wage)) + sum(s.scouts.map((x) => x.wage));
export const academyCost = (s: Save) => academySquad(s).length * 350 + me(s).facilities.youth * 900;
/** A typical week, for the finance screen. */
export function weekBudget(s: Save) { const c = me(s), k = commercial(c, s.manager.fanMood); return { in: k.tv + k.sponsor + k.merch + projectedGate(s, c.ticket) * 18 / 52, tv: k.tv, sponsor: k.sponsor, merch: k.merch, gate: projectedGate(s, c.ticket) * 18 / 52, wages: playerWages(s), staff: staffWages(s) + s.manager.wage, upkeep: upkeepOf(c), academy: academyCost(s) }; }

// ---- gates ----
/** Share of the usual crowd that still turns up at this price. */
export const priceDraw = (c: Club, ticket: number) => Math.exp(-0.8 * (ticket / fairTicket(c) - 1));
export const projectedCrowd = (s: Save, ticket: number) => Math.round(clamp(me(s).capacity * 0.86 * priceDraw(me(s), ticket) * (0.88 + s.manager.fanMood / 500), 0, me(s).capacity));
export const projectedGate = (s: Save, ticket: number) => projectedCrowd(s, ticket) * ticket * hospitality(me(s));
const hospitality = (c: Club) => 1.04 + c.facilities.stadium * 0.012;
/** Fan mood drifts toward this at the current price. */
export const moodPull = (c: Club, ticket = c.ticket) => clamp(Math.round(58 - (ticket / fairTicket(c) - 1) * 60), 10, 85);
export function matchIncome(s: Save, f: Fixture) {
  const h = s.clubs[f.home], r = f.result!, k = f.compId === 'FR' ? 0.35 : f.compId === 'CONT' ? 1.15 : f.compId.startsWith('CUP') ? 0.8 : 1;
  if (f.home === s.clubId && !f.neutral) r.attendance = Math.round(clamp(r.attendance * priceDraw(h, h.ticket) * (0.88 + s.manager.fanMood / 500), h.capacity * 0.08, h.capacity));
  const gate = r.attendance * h.ticket * hospitality(h) * k;
  for (const [id, share] of f.neutral ? ([[f.home, 0.5], [f.away, 0.5]] as const) : ([[f.home, 1]] as const)) if (id === s.clubId) { const o = s.clubs[f.home === s.clubId ? f.away : f.home]; post(s, 'tickets', gate * share, `${r.attendance.toLocaleString('en-GB')} for ${o.short}${f.neutral ? ', half share' : ''}`); } else s.clubs[id].balance += Math.round(gate * share);
  if (f.compId === 'CONT') for (const id of [f.home, f.away]) { const won = id === f.home ? r.hg > r.ag : r.ag > r.hg, fee = won ? 1.2e6 : 0.5e6; if (id === s.clubId) post(s, 'prize', fee, `Continental ${won ? 'win' : 'appearance'} money`); else s.clubs[id].balance += fee; }
}

export function weeklyFinance(s: Save) {
  const c = me(s), O = office(s), w = commercial(c, s.manager.fanMood);
  post(s, 'tv', w.tv, 'Broadcast payment'); post(s, 'sponsor', w.sponsor, 'Sponsors'); post(s, 'merch', w.merch, 'Club shop');
  post(s, 'wages', -playerWages(s), 'Players'); post(s, 'staff', -(sum(c.staff.map((x) => x.wage)) + s.manager.wage), 'Coaches and manager'); post(s, 'academy', -(academyCost(s) + sum(s.scouts.map((x) => x.wage))), 'Academy and scouts'); post(s, 'facilities', -upkeepOf(c), 'Ground and training centre upkeep');
  const bill = new Map<number, number>(); for (const k in s.players) { const p = s.players[k]; if (!p.contract || p.academy || p.clubId == null) continue; if (p.loan) { const a = (p.contract.wage * p.loan.wageShare) / 100; bill.set(p.clubId, (bill.get(p.clubId) ?? 0) + a); bill.set(p.loan.fromClubId, (bill.get(p.loan.fromClubId) ?? 0) + p.contract.wage - a); } else bill.set(p.clubId, (bill.get(p.clubId) ?? 0) + p.contract.wage); }
  for (const x of Object.values(s.clubs)) if (x.id !== c.id) { const k = commercial(x); const net = k.tv + k.sponsor + k.merch - (bill.get(x.id) ?? 0) - upkeepOf(x) - 20000; x.balance += Math.round(net + (x.balance < 2e6 ? (2e6 - x.balance) * 0.08 + Math.max(0, -net) * 0.8 : 0)); /* owners step in before a club runs dry */ }
  for (const p of [...O.projects]) {
    if (p.left > 0) { p.left--; post(s, 'facilities', -p.instalment, `${FACILITY[p.kind].name}, instalment`); }
    if (s.day >= p.done) { if (p.kind === 'stadium') { c.capacity += p.seats; } c.facilities[p.kind] = p.to; if (p.left <= 0) O.projects = O.projects.filter((x) => x !== p); else p.done = 1e9; sendMail(s, { from: 'Facilities manager', tag: 'board', subject: `${FACILITY[p.kind].name}: work finished`, body: p.kind === 'stadium' ? `${p.seats.toLocaleString('en-GB')} new seats are open. ${c.stadium} now holds ${c.capacity.toLocaleString('en-GB')}.` : `${FACILITY[p.kind].name} is now at level ${p.to}. ${effectText(p.kind, p.to)}` }); }
  }
  O.projects = O.projects.filter((p) => !(p.done === 1e9 && p.left <= 0));
  s.manager.fanMood = clamp(s.manager.fanMood + (moodPull(c) - s.manager.fanMood) * 0.02, 0, 100);
  O.balances.push([s.day, c.balance]); if (O.balances.length > 160) O.balances.shift();
  if (s.staffMarket.length < 8 || rnd(s) < 0.15) refreshStaffMarket(s);
}

// ---- facilities ----
export const FACILITY: Record<Facility, { name: string; text: string }> = {
  training: { name: 'Training centre', text: 'Pitches, gym and analysis rooms for the first team.' }, youth: { name: 'Academy buildings', text: 'Junior pitches, classrooms and lodgings.' }, medical: { name: 'Medical centre', text: 'Treatment rooms, scanners and a pool.' }, stadium: { name: 'Stadium', text: 'Seats, concourses and hospitality.' },
};
export function effectText(k: Facility, l: number): string {
  if (k === 'medical') return `Injuries last ${Math.round((1.2 - l * 0.04) * 100)}% of the usual time.`;
  if (k === 'youth') return `${12 + l} academy places, youngsters improve ${Math.round(((0.0034 + l * 0.00062) / (0.0034 + 5 * 0.00062)) * 100)}% as fast as at a level 5 club.`;
  if (k === 'training') return `First-team training gains run at ${Math.round((0.9 + l * 0.02) * 100)}% of the normal rate.`;
  return `Hospitality adds ${(4 + l * 1.2).toFixed(1)}% to every gate.`;
}
export const upgradeCost = (k: Facility, from: number) => nice({ training: 300_000, youth: 230_000, medical: 190_000, stadium: 650_000 }[k] * Math.pow(from + 1, 1.75));
export const newSeats = (c: Club) => Math.round((1200 + c.capacity * 0.09) / 100) * 100;
export const buildWeeks = (from: number) => 8 + from * 3;
export function startUpgrade(s: Save, k: Facility, plan: 'cash' | 'instalments'): string | null {
  const c = me(s), O = office(s), l = c.facilities[k]; if (l >= 10) return 'Already the best there is.'; if (O.projects.some((p) => p.kind === k)) return 'Work is already under way there.'; if (O.projects.length >= 2) return 'The board allows two building projects at a time.';
  const cost = upgradeCost(k, l), weeks = buildWeeks(l), seats = k === 'stadium' ? newSeats(c) : 0, first = plan === 'cash' ? cost : nice(cost * 0.2);
  if (c.balance < first) return 'There is not enough in the bank to start.';
  post(s, 'facilities', -first, `${FACILITY[k].name} to level ${l + 1}${plan === 'cash' ? '' : ', deposit'}`); O.projects.push({ kind: k, to: l + 1, started: s.day, done: s.day + weeks * 7, instalment: plan === 'cash' ? 0 : Math.round((cost * 0.88) / 52), left: plan === 'cash' ? 0 : 52, seats }); return null;
}

// ---- staff ----
export const DEPTS: { id: StaffDept; name: string }[] = [{ id: 'attack', name: 'Attacking' }, { id: 'midfield', name: 'Midfield' }, { id: 'defence', name: 'Defensive' }, { id: 'goalkeeping', name: 'Goalkeeping' }, { id: 'fitness', name: 'Fitness' }, { id: 'medical', name: 'Medical' }];
const mids = (s: Save) => me(s).rep / 12;
export function refreshStaffMarket(s: Save) { s.staffMarket = DEPTS.flatMap((d) => Array.from({ length: 3 }, (_, i) => genStaff(s, s.season, d.id, mids(s) - 1 + i * 1.3 + rnd(s) * 1.6, randomNat(s, me(s).nation, 0.4)))); }
export const staffIn = (s: Save, d: StaffDept) => me(s).staff.find((x) => x.dept === d);
export const severance = (s: Save, x: Staff) => x.wage * 10;
export function hireStaff(s: Save, id: number): string | null { const i = s.staffMarket.findIndex((x) => x.id === id); if (i < 0) return 'They have taken another job.'; const n = s.staffMarket[i], c = me(s), old = staffIn(s, n.dept); if (old && severance(s, old) > c.balance) return 'The club cannot cover the pay-off for the current coach.'; if (old) post(s, 'staff', -severance(s, old), `Pay-off, ${old.name}`); c.staff = [...c.staff.filter((x) => x.dept !== n.dept), n]; s.staffMarket.splice(i, 1); return null; }
export function extendStaff(s: Save, id: number): string | null { const x = me(s).staff.find((q) => q.id === id); if (!x) return 'They have left.'; if (x.until - s.season >= 4) return 'They already have a long deal.'; x.until += 2; x.wage = nice(x.wage * 1.08); return null; }
function staffContracts(s: Save) {
  for (const c of Object.values(s.clubs)) c.staff = c.staff.map((x) => { if (x.until > s.season) return x; if (c.id !== s.clubId) return { ...x, until: s.season + int(s, 1, 3) }; const n = genStaff(s, s.season, x.dept, Math.max(1, x.skill - 2), randomNat(s, c.nation, 0.8)); n.until = s.season + 1; sendMail(s, { from: 'Club secretary', tag: 'staff', subject: `${x.name} has left`, body: `The contract of our ${x.dept} coach ran out on 30 June. ${n.name} (skill ${n.skill}) is covering. You can hire a replacement under Club, Staff.` }); return n; });
}

// ---- board money ----
export function requestFunds(s: Save, kind: 'transfer' | 'wage', size: 1 | 2 | 3): { ok: boolean; text: string; amount: number } {
  const c = me(s), O = office(s), amount = requestSize(s, kind, size);
  if (O.asks >= 3) return { ok: false, amount: 0, text: 'The board has heard enough requests for one season.' }; if (s.day - O.lastAsk < 30) return { ok: false, amount: 0, text: `They want a month between requests. Try again after ${fmtDay(O.lastAsk + 30)}.` };
  O.asks++; O.lastAsk = s.day; const affordable = kind === 'transfer' ? c.transferBudget + amount <= c.balance * 0.95 : commercial(c).tv * 0.4 + c.balance / 60 > amount, p = clamp((s.manager.boardTrust - 35) / 60 - (size - 1) * 0.16 - (O.asks - 1) * 0.12, 0, 0.95);
  if (!affordable) return { ok: false, amount: 0, text: 'The money is not there. The accounts would not stand it.' };
  if (rnd(s) > p) { trustChange(s, -size, 'Turned down a request for more money'); return { ok: false, amount: 0, text: s.manager.boardTrust < 50 ? 'Results first, then we can talk about money.' : 'Not this time. Work with what you have.' }; }
  if (kind === 'transfer') c.transferBudget += amount; else c.wageBudget += amount; trustChange(s, -1, 'Extra money granted, more expected'); return { ok: true, amount, text: 'Approved. They will expect to see it on the pitch.' };
}
export const requestSize = (s: Save, kind: 'transfer' | 'wage', size: 1 | 2 | 3) => (kind === 'transfer' ? nice(Math.max(4e5, me(s).transferBudget * 0.12, me(s).balance * 0.08) * size) : nice(me(s).wageBudget * 0.04 * size));
export function trustChange(s: Save, delta: number, reason: string) { delta = Math.round(delta * 10) / 10; if (!delta) return; const m = s.manager; m.boardTrust = clamp(m.boardTrust + delta, s.settings.sacking ? 0 : 5, 100); const l = office(s).trust; l.unshift({ day: s.day, delta, reason }); if (l.length > 40) l.length = 40; }
export function moodChange(s: Save, delta: number, reason: string) { delta = Math.round(delta * 10) / 10; if (!delta) return; s.manager.fanMood = clamp(s.manager.fanMood + delta, 0, 100); const l = office(s).mood; l.unshift({ day: s.day, delta, reason }); if (l.length > 40) l.length = 40; }

/** Budgets for the new season. Runs after the season number has moved on. */
export function setBudgets(s: Save, c: Club) {
  const user = c.id === s.clubId, bill = clubPlayers(s, c.id).reduce((n, p) => n + (p.contract?.wage ?? 0), 0), t = user ? 0.75 + s.manager.boardTrust / 200 : 1;
  c.transferBudget = nice(clamp(c.balance * 0.5 * t, 0, Math.pow(c.rep / 100, 4) * 190e6 + 1e6)); c.wageBudget = nice(Math.max(typicalWages(c.rep) * 1.08 * (user ? t : 1), Math.min(bill * 1.03, typicalWages(c.rep) * 1.3)));
}
/** Cash above this is partly paid out to the owners each summer. */
export const reserveLimit = (c: Club) => nice(Math.pow(c.rep / 100, 4) * 190e6 + 14e6);
export function seasonFinance(s: Save) {
  for (const c of Object.values(s.clubs)) { if (c.id !== s.clubId) { const base = Math.pow(c.rep / 100, 5) * 260e6 + 1.5e6; c.balance = Math.round(base + (c.balance - base) * 0.45); c.ticket = fairTicket(c); if (rnd(s) < 0.08) { const k = pick(s, ['training', 'youth', 'medical'] as const); c.facilities[k] = Math.min(10, c.facilities[k] + 1); } } setBudgets(s, c); }
  const O = office(s), c = me(s); O.asks = 0; staffContracts(s); refreshStaffMarket(s);
  const keep = reserveLimit(c), cut = nice(Math.max(0, c.balance - keep) * 0.6); if (cut > 1e5) { post(s, 'other', -cut, 'Paid out to the owners'); setBudgets(s, c); sendMail(s, { from: 'Finance director', tag: 'board', subject: `The owners take ${money(cut)} out of the club`, body: `Every summer the owners draw on cash above ${money(keep)}. We held more than that, so 60% of the excess has gone out. Money spent on players or buildings during the season stays in the club.` }); } if (c.balance < 0) sendMail(s, { from: 'Finance director', tag: 'board', subject: 'We start the season in the red', body: 'There is no transfer budget until the accounts recover. Selling a player or trimming the wage bill is the quickest way out.' });
}
