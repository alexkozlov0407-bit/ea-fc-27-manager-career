import type { Attr, Player, Pos, Prospect, Save, Scout, ScoutMission, TrainingFocus } from './types';
import { POSITIONS } from './types';
import { WEIGHTS, academySquad, calcValue, clubPlayers, fairWage, fullName, refreshOvr, touchSquads } from './ratings';
import { NATIONS, defaultPlan, genPlayer, nationByCode } from './world';
import { onMail, postNews, sendMail } from './inbox';
import { post } from './finance';
import { ageOn, chance, clamp, dayOf, gauss, int, nice, pick, rnd, weekday, weighted, ymd } from './util';

/** What the coaches know about one academy player. */
export interface YouthFile { joined: number; est: [number, number]; spread: number; log: [number, number][]; waiting: number; source: string }
export interface AcademyState { files: Record<number, YouthFile>; intake: number; warned: number }
declare module './types' { interface Save { yard?: AcademyState } }

const yard = (s: Save) => (s.yard ??= { files: {}, intake: 0, warned: 0 });
export const youthLevel = (s: Save) => s.clubs[s.clubId].facilities.youth;
export const academyPlaces = (s: Save) => 12 + youthLevel(s);
export const maxScouts = (s: Save) => 3 + (youthLevel(s) >= 6 ? 1 : 0) + (youthLevel(s) >= 9 ? 1 : 0);
export const academyWeekly = (s: Save) => academySquad(s).length * 350 + youthLevel(s) * 900;
const age = (s: Save, p: Player) => ageOn(p.born, s.day);

export function youthFile(s: Save, p: Player): YouthFile { return (yard(s).files[p.id] ??= { joined: s.day, est: [0, 0], spread: 8, log: [[s.day, p.ovr]], waiting: 0, source: 'Academy' }); }
/** Estimated rating and ceiling. Bands close as coaches see more of the player. */
export function youthRange(s: Save, p: Player): { ovr: [number, number]; pot: [number, number] } {
  const f = youthFile(s, p), k = Math.exp(-(s.day - f.joined) / 7 / 34), wo = f.spread * 0.45 * k, wp = Math.max(1.6, f.spread * (0.25 + 0.75 * k)), po = p.pot + f.est[1] * k;
  const lo = clamp(Math.round(po - wp), p.ovr, 97), hi = clamp(Math.round(po + wp), lo + 1, 98);
  return { ovr: [Math.max(20, Math.round(p.ovr + f.est[0] * k - wo)), Math.round(p.ovr + f.est[0] * k + wo)], pot: [lo, hi] };
}
export const YOUTH_FOCUS: { id: TrainingFocus; name: string; attrs: Attr[] }[] = [
  { id: 'balanced', name: 'All-round', attrs: [] }, { id: 'finishing', name: 'Finishing', attrs: ['finishing', 'longShots', 'composure'] }, { id: 'creation', name: 'Passing and vision', attrs: ['shortPass', 'longPass', 'vision', 'crossing'] },
  { id: 'dribbling', name: 'Close control', attrs: ['dribbling', 'firstTouch', 'agility'] }, { id: 'defending', name: 'Defending', attrs: ['tackling', 'marking', 'positioning'] }, { id: 'aerial', name: 'In the air', attrs: ['heading', 'jumping', 'strength'] },
  { id: 'engine', name: 'Engine', attrs: ['stamina', 'workRate', 'strength'] }, { id: 'pace', name: 'Speed', attrs: ['pace', 'agility'] }, { id: 'goalkeeping', name: 'Goalkeeping', attrs: ['reflexes', 'handling', 'command', 'kicking'] },
];

// ---- making youngsters ----
const YP: Pos[] = ['GK', 'RB', 'CB', 'CB', 'LB', 'DM', 'CM', 'CM', 'AM', 'RW', 'LW', 'ST', 'ST'];
function youngster(s: Save, nat: string, pos: Pos, lift: number): Player {
  const c = s.clubs[s.clubId], a = weighted(s, [15, 16, 17, 18], (x) => [2, 4, 4, 2][x - 15]);
  const pot = clamp(gauss(s, 55 + c.rep * 0.13 + youthLevel(s) * 0.9 + lift, 6.8), 48, 94), ovr = clamp(gauss(s, 35 + (a - 15) * 3.4 + (pot - 60) * 0.32, 3.2), 28, Math.min(66, pot - 4));
  const p = genPlayer(s, s.day, { pos, ovr: Math.round(ovr), age: a - 0.5, nat, potGap: pot - ovr, academy: true }); p.personality = weighted(s, ['professional', 'ambitious', 'loyal', 'temperamental', 'relaxed', 'leader'] as const, (x) => (x === 'temperamental' || x === 'relaxed' ? 1 : 1.3)); return p;
}
function enrol(s: Save, p: Player, est: [number, number], spread: number, source: string) { p.clubId = s.clubId; p.academy = true; p.contract = null; p.value = calcValue(p, s.day, s.season); s.players[p.id] = p; yard(s).files[p.id] = { joined: s.day, est, spread, log: [[s.day, p.ovr]], waiting: 0, source }; touchSquads(); }
const NOTES: Record<string, string[]> = {
  high: ['Stood out on a poor pitch in the rain. We should not wait.', 'Two other clubs had people in the stand.', 'Does things at this age you cannot coach.'],
  mid: ['Good habits, tidy on the ball. Worth a place.', 'Quiet first half, ran the second.', 'Raw, but the attitude is right.'],
  low: ['Honest player. I would only take them if you need the position.', 'Physically ready, not sure how much more is in there.', 'Decent, no more than that today.'],
};
function prospect(s: Save, sc: Pick<Scout, 'id' | 'judgement' | 'experience'>, nat: string, focus: Pos | 'any', lift = 0): Prospect {
  const player = youngster(s, nat, focus === 'any' ? pick(s, YP) : focus, lift + (sc.experience - 3) * 1.3), err = 6.5 - sc.judgement, eo = gauss(s, 0, err * 0.5), ep = gauss(s, 0, err * 0.75), wo = 1 + err * 0.6, wp = 2.5 + err * 1.15;
  const lo = clamp(Math.round(player.pot + ep - wp), 40, 96), hi = clamp(Math.round(player.pot + ep + wp), lo + 2, 98), mid = (lo + hi) / 2, b = 60 + s.clubs[s.clubId].rep * 0.16;
  return { player, scoutId: sc.id, found: s.day, expires: s.day + int(s, 24, 38), ovrRange: [Math.round(player.ovr + eo - wo), Math.round(player.ovr + eo + wo)], potRange: [lo, hi], note: pick(s, NOTES[mid > b + 7 ? 'high' : mid > b - 3 ? 'mid' : 'low']) };
}
/** One-off fee to the youngster's junior club. */
export const signingCost = (q: Prospect) => (q.scoutId === 0 ? 0 : nice(8000 + Math.pow(Math.max(0, (q.potRange[0] + q.potRange[1]) / 2 - 55), 2) * 420));

// ---- user actions ----
export function signProspect(s: Save, playerId: number): string | null {
  const q = s.prospects.find((x) => x.player.id === playerId); if (!q) return 'That report has expired.';
  if (academySquad(s).length >= academyPlaces(s)) return `The academy is full (${academyPlaces(s)} places). Promote or release someone first.`;
  const cost = signingCost(q); if (cost > s.clubs[s.clubId].balance) return 'The club cannot cover the fee.';
  if (cost) post(s, 'academy', -cost, `Signed ${fullName(q.player)} for the academy`);
  const sc = s.scouts.find((x) => x.id === q.scoutId); enrol(s, q.player, [(q.ovrRange[0] + q.ovrRange[1]) / 2 - q.player.ovr, (q.potRange[0] + q.potRange[1]) / 2 - q.player.pot], (q.potRange[1] - q.potRange[0]) / 2, sc ? `Found by ${sc.name}` : 'Local intake');
  s.prospects = s.prospects.filter((x) => x !== q); return null;
}
export function passProspect(s: Save, playerId: number) { s.prospects = s.prospects.filter((x) => x.player.id !== playerId); }

export const missionCost = (weeks: number, abroad: boolean, sc: Scout) => nice(weeks * (abroad ? 3800 : 1800) * (0.8 + sc.experience * 0.1));
export function sendScout(s: Save, scoutId: number, nation: string, focus: Pos | 'any', weeks: number): string | null {
  const sc = s.scouts.find((x) => x.id === scoutId); if (!sc) return 'No such scout.'; if (sc.mission) return `${sc.name} is already away.`;
  const c = s.clubs[s.clubId], cost = missionCost(weeks, nation !== c.nation, sc); if (cost > c.balance) return 'The club cannot cover the trip.';
  post(s, 'academy', -cost, `${sc.name} to ${nationByCode(nation).name}, ${weeks} weeks`); sc.mission = { nation, focus, started: s.day, ends: s.day + weeks * 7, nextReport: s.day + 28 }; return null;
}
export function recallScout(s: Save, scoutId: number) { const sc = s.scouts.find((x) => x.id === scoutId); if (sc) sc.mission = null; }
export function hireScout(s: Save, id: number): string | null { const i = s.scoutMarket.findIndex((x) => x.id === id); if (i < 0) return 'They have taken another job.'; if (s.scouts.length >= maxScouts(s)) return `You can employ ${maxScouts(s)} scouts at this facility level.`; s.scouts.push(s.scoutMarket.splice(i, 1)[0]); return null; }
/** Ends the contract with four weeks' pay. */
export function fireScout(s: Save, id: number) { const sc = s.scouts.find((x) => x.id === id); if (!sc) return; post(s, 'academy', -sc.wage * 4, `Notice pay, ${sc.name}`); s.scouts = s.scouts.filter((x) => x !== sc); }

export function promoteYouth(s: Save, playerId: number): string | null {
  const p = s.players[playerId]; if (!p || !p.academy || p.clubId !== s.clubId) return 'That player is not in your academy.';
  const squad = clubPlayers(s, s.clubId); if (squad.length >= 32) return 'The first-team squad is full at 32. Move someone on first.';
  const used = new Set(squad.map((q) => q.squadNo)); let n = 30; while (used.has(n) && n < 99) n++;
  Object.assign(p, { academy: false, squadNo: n, morale: clamp(p.morale + 14, 0, 100), sharpness: 45, unrest: 0, training: defaultPlan(p.pos), seasonStartOvr: p.ovr });
  p.contract = { wage: Math.max(500, nice(fairWage(p.ovr, age(s, p), s.clubs[s.clubId].rep) * 0.9)), until: s.season + 3, role: 'prospect', releaseClause: null, signingBonus: 0, goalBonus: 0 }; p.value = calcValue(p, s.day, s.season);
  delete yard(s).files[p.id]; touchSquads(); postNews(s, { headline: `${p.last} steps up`, body: `${fullName(p)}, ${age(s, p)}, joins the first team at ${s.clubs[s.clubId].name} from the academy.`, kind: 'feature', clubId: s.clubId, playerId: p.id }); return null;
}
function leave(s: Save, p: Player, to: number | null) { p.academy = false; p.clubId = to; if (to != null) { p.contract = { wage: Math.max(400, nice(fairWage(p.ovr, 18, s.clubs[to].rep) * 0.9)), until: s.season + 3, role: 'prospect', releaseClause: null, signingBonus: 0, goalBonus: 0 }; p.squadNo = 40 + (p.id % 50); } p.training = defaultPlan(p.pos); delete yard(s).files[p.id]; touchSquads(); }
export function releaseYouth(s: Save, playerId: number) { const p = s.players[playerId]; if (p?.academy && p.clubId === s.clubId) leave(s, p, null); }
/** Clear the academy when the manager changes club. The two best join the old club's first team. */
export function closeAcademy(s: Save) { academySquad(s).sort((a, b) => b.pot - a.pot).forEach((p, i) => leave(s, p, i < 2 ? s.clubId : null)); s.prospects = []; s.scouts = []; s.scoutMarket = []; s.yard = undefined; }

// ---- running it ----
function genScout(s: Save, j: number, e: number): Scout { const n = pick(s, NATIONS), J = clamp(Math.round(j), 1, 5), E = clamp(Math.round(e), 1, 5); return { id: s.nextId++, name: `${pick(s, n.first)} ${pick(s, n.last)}`, nat: n.code, judgement: J, experience: E, wage: nice(500 + (J * J * 190 + E * E * 110)), mission: null }; }
function fillMarket(s: Save) { s.scoutMarket = Array.from({ length: 6 }, () => genScout(s, 1 + rnd(s) * 4.6, 1 + rnd(s) * 4.6)).sort((a, b) => b.judgement + b.experience - a.judgement - a.experience); }
export function initAcademy(s: Save) {
  s.yard = { files: {}, intake: 0, warned: 0 }; const c = s.clubs[s.clubId]; s.prospects = []; s.scouts = [genScout(s, 2.5 + c.rep / 60, 2 + c.rep / 60)]; fillMarket(s);
  (['GK', 'CB', 'CM', 'LW', 'ST', pick(s, YP)] as Pos[]).forEach((pos, i) => enrol(s, youngster(s, chance(s, 0.8) ? c.nation : pick(s, NATIONS).code, pos, i === 3 ? 6 : 0), [gauss(s, 0, 1.5), gauss(s, 0, 3)], 7, 'Came through the juniors'));
  for (const p of academySquad(s)) youthFile(s, p).joined -= int(s, 60, 240);
}
/** Rating points gained per week for a player this far from the ceiling. */
export const weeklyGain = (gap: number, level: number) => Math.max(0, gap) * (0.0034 + level * 0.00062);
function grow(s: Save, p: Player) {
  const lvl = youthLevel(s), mood = p.personality === 'professional' ? 1.15 : p.personality === 'relaxed' ? 0.88 : 1, d = weeklyGain(p.pot - p.ovr, lvl) * mood * (0.5 + rnd(s)), w = WEIGHTS[p.pos], focus = YOUTH_FOCUS.find((f) => f.id === p.training.focus)?.attrs ?? [];
  for (const k in p.attrs) { const a = k as Attr, key = (w[a] ?? 0) > 0; let g = key ? d : p.pos !== 'GK' && ['reflexes', 'handling', 'command', 'kicking'].includes(a) ? 0 : d * 0.55; if (focus.length) g *= focus.includes(a) ? 1.9 : 0.82; p.attrs[a] = clamp(p.attrs[a] + g, 1, 97); }
  refreshOvr(p); if (chance(s, 0.012)) p.pot = clamp(p.pot + (chance(s, 0.5) ? 1 : -1), p.ovr, 95);
  const f = youthFile(s, p); if (!f.log.length || s.day - f.log[f.log.length - 1][0] >= 28) { f.log.push([s.day, Math.round((p.ovr + 0) * 10) / 10]); if (f.log.length > 30) f.log.shift(); } p.fitness = 100;
}
const isReady = (s: Save, p: Player, level: number) => age(s, p) >= 17 && p.ovr >= level;
export function firstTeamLevel(s: Save) { const o = clubPlayers(s, s.clubId).map((p) => p.ovr).sort((a, b) => b - a); return (o[Math.min(o.length - 1, 21)] ?? 55) - 1; }
export function dailyAcademy(s: Save) {
  if (!s.clubId) return; const { y, m, d } = ymd(s.day), Y = yard(s);
  s.prospects = s.prospects.filter((q) => q.expires > s.day);
  for (const sc of s.scouts) { const ms = sc.mission; if (!ms) continue; if (s.day >= ms.nextReport) { fileReport(s, sc, ms); ms.nextReport += 28; } if (s.day >= ms.ends) { sc.mission = null; sendMail(s, { from: sc.name, tag: 'academy', subject: `Back from ${nationByCode(ms.nation).name}`, body: 'The trip is done. I am free for the next assignment whenever you want to send me out.' }); } }
  if (m === 3 && d === 15 && Y.intake !== y) { Y.intake = y; intakeDay(s); }
  if (d === 1) fillMarket(s);
  if (m === 5 && d === 10 && Y.warned !== y) { Y.warned = y; const old = academySquad(s).filter((p) => ageOn(p.born, dayOf(y, 7, 1)) >= 20); if (old.length) sendMail(s, { from: 'Head of academy', tag: 'academy', stop: true, subject: old.length === 1 ? `Decide on ${old[0].last} by 30 June` : `Decide on ${old.length} players by 30 June`, body: `${old.map(fullName).join(', ')} will be too old for the academy next season. Anyone you do not promote will leave for nothing.`, actions: [{ id: 'academy.promoteold', label: old.length === 1 ? `Promote ${old[0].last}` : 'Promote them all' }, { id: 'academy.later', label: 'I will look at it' }] }); }
  if (weekday(s.day) !== 1) return;
  const level = firstTeamLevel(s);
  for (const p of academySquad(s)) {
    grow(s, p); const f = youthFile(s, p); if (!isReady(s, p, level)) { f.waiting = 0; continue; } f.waiting++;
    if (f.waiting === 9) sendMail(s, { from: 'Head of academy', tag: 'academy', stop: true, playerId: p.id, subject: `${p.last} wants a chance`, body: `${fullName(p)}, ${age(s, p)}, is good enough for your squad and knows it. If nothing changes in the next month another club will offer a way in.`, actions: [{ id: 'academy.promote', label: 'Promote to the first team' }, { id: 'academy.patience', label: 'Ask for patience' }] });
    if (f.waiting >= 14 && chance(s, 0.35)) { const to = pick(s, Object.values(s.clubs).filter((c) => c.id !== s.clubId && Math.abs(c.rep - s.clubs[s.clubId].rep) < 14 && clubPlayers(s, c.id).length < 30)); if (!to) continue; const fee = nice(p.value * 0.35); leave(s, p, to.id); post(s, 'transfer-in', fee, `Training compensation, ${fullName(p)}`); sendMail(s, { from: 'Head of academy', tag: 'academy', clubId: to.id, playerId: p.id, subject: `${p.last} has gone`, body: `${fullName(p)} got tired of waiting and signed for ${to.name}. We receive training compensation, nothing more.` }); }
  }
}
function fileReport(s: Save, sc: Scout, ms: ScoutMission) {
  const n = int(s, 1, 2 + (sc.experience >= 4 ? 1 : 0)), found = Array.from({ length: n }, () => prospect(s, sc, ms.nation, ms.focus)); s.prospects.unshift(...found); const best = [...found].sort((a, b) => b.potRange[1] - a.potRange[1])[0];
  sendMail(s, { from: sc.name, tag: 'academy', stop: true, playerId: best.player.id, subject: `${n === 1 ? 'One player' : n + ' players'} worth a look in ${nationByCode(ms.nation).name}`, body: `${found.map((q) => `${fullName(q.player)}, ${age(s, q.player)}, ${q.player.pos}: could reach ${q.potRange[0]} to ${q.potRange[1]}. ${q.note}`).join('\n')}\n\nThe reports are on your scouting desk in the academy for about four weeks.`, actions: [{ id: 'academy.signbest', label: `Sign ${best.player.last}` }, { id: 'academy.later', label: 'Decide at the scouting desk' }] });
}
function intakeDay(s: Save) {
  const c = s.clubs[s.clubId], n = 3 + Math.round(youthLevel(s) / 3), local = { id: 0, judgement: 3, experience: 3 }, found = Array.from({ length: n }, () => prospect(s, local, chance(s, 0.85) ? c.nation : pick(s, NATIONS).code, 'any', -1.5)); found.forEach((q) => { q.expires = s.day + 45; }); s.prospects.unshift(...found);
  sendMail(s, { from: 'Head of academy', tag: 'academy', stop: true, subject: `Trial day: ${n} youngsters from the area`, body: `This year's local group came in today. ${n} earned a closer look and none of them costs a fee. They need an answer by the end of April.`, actions: [{ id: 'academy.signall', label: 'Sign as many as fit' }, { id: 'academy.later', label: 'Decide at the scouting desk' }] });
}
/** End of June: over-age players leave. */
export function seasonAcademy(s: Save) {
  const next = dayOf(s.season + 1, 7, 1), gone = academySquad(s).filter((p) => ageOn(p.born, next) >= 20); for (const p of gone) leave(s, p, null);
  if (gone.length) sendMail(s, { from: 'Head of academy', tag: 'academy', subject: 'Academy leavers', body: `${gone.map(fullName).join(', ')} ${gone.length === 1 ? 'has' : 'have'} left the club at the end of their youth terms.` });
}
onMail('academy.later', () => 'The reports stay on the scouting desk');
onMail('academy.signbest', (s, m) => { const q = s.prospects.find((x) => x.player.id === m.playerId); if (!q) return 'The report has expired'; return signProspect(s, q.player.id) ?? `${q.player.last} joins the academy`; });
onMail('academy.signall', (s) => { let n = 0; for (const q of s.prospects.filter((x) => x.scoutId === 0).sort((a, b) => b.potRange[1] - a.potRange[1])) if (!signProspect(s, q.player.id)) n++; return n ? `${n} joined the academy` : 'No places free in the academy'; });
onMail('academy.promote', (s, m) => promoteYouth(s, m.playerId!) ?? 'Promoted to the first team');
onMail('academy.patience', (s, m) => { const p = s.players[m.playerId!]; if (!p?.academy) return 'Too late'; const ok = chance(s, p.personality === 'loyal' ? 0.9 : p.personality === 'ambitious' ? 0.35 : 0.6); youthFile(s, p).waiting = ok ? -12 : 10; return ok ? `${p.last} will give it a few more months` : `${p.last} was not convinced`; });
onMail('academy.promoteold', (s) => { let n = 0, e = ''; for (const p of academySquad(s).filter((q) => ageOn(q.born, dayOf(s.season + 1, 7, 1)) >= 20)) { const r = promoteYouth(s, p.id); if (r) e = r; else n++; } return n ? `${n} promoted` : e || 'Nobody left to promote'; });
export const FOCUS_POS: (Pos | 'any')[] = ['any', ...POSITIONS];
