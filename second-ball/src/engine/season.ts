import type { Club, Competition, Fixture, MatchResult, ManagerSeason, Player, Save, Stop, TableRow } from './types';
import { CONTINENTAL_NAME, CUP_NAMES, LEAGUE_NATIONS, SEASON_START, emptyStats, windows } from './world';
import { avgRating, calcValue, clubPlayers, fullName, touchSquads } from './ratings';
import { quickSim, matchTactic } from './quick';
import { postNews, sendMail } from './inbox';
import { chance, clamp, dayOf, fmtDay, nid, ordinal, pick, seasonLabel, shuffle, weekday, ymd } from './util';
import { afterMatchPlayers, dailyPlayers, seasonAgeing, weeklyTraining } from './growth';
import { dailyTransfers, seasonContracts } from './transfers';
import { dailyAcademy, seasonAcademy } from './academy';
import { matchIncome, post, seasonFinance, weeklyFinance } from './finance';
import { afterUserMatchBoard, monthlyBoard, newObjectives, seasonReview } from './board';
import { afterUserMatchPress } from './press';

export const SEASON_END = (y: number) => dayOf(y + 1, 6, 30);
const addFx = (s: Save, f: Omit<Fixture, 'id' | 'result'>) => { const x: Fixture = { ...f, id: nid(s), result: null }; s.fixtures[x.id] = x; invalidate(); return x; };

// ---- lookups (cached per save revision of the fixture list) ----
let fxFor: Save | null = null, byDay = new Map<number, Fixture[]>(), byComp = new Map<string, Fixture[]>();
export function invalidate() { fxFor = null; }
function index(s: Save) { if (fxFor === s) return; fxFor = s; byDay = new Map(); byComp = new Map(); for (const k in s.fixtures) { const f = s.fixtures[k]; const a = byDay.get(f.day); a ? a.push(f) : byDay.set(f.day, [f]); const b = byComp.get(f.compId); b ? b.push(f) : byComp.set(f.compId, [f]); } }
export const fixturesOn = (s: Save, day: number) => { index(s); return byDay.get(day) ?? []; };
export const compFixtures = (s: Save, compId: string) => { index(s); return byComp.get(compId) ?? []; };
export const clubFixtures = (s: Save, clubId: number) => Object.values(s.fixtures).filter((f) => f.home === clubId || f.away === clubId).sort((a, b) => a.day - b.day);
export const nextFixture = (s: Save, clubId = s.clubId) => clubFixtures(s, clubId).find((f) => !f.result && f.day >= s.day) ?? null;
export const lastFixture = (s: Save, clubId = s.clubId) => clubFixtures(s, clubId).filter((f) => f.result).pop() ?? null;
export const compName = (s: Save, f: Fixture) => (f.compId === 'FR' ? 'Friendly' : s.comps[f.compId]?.name ?? '');
export const leagueComp = (s: Save, clubId = s.clubId) => s.comps['L' + s.clubs[clubId].leagueId];

export function tableFrom(ids: number[], fx: Fixture[]): TableRow[] {
  const m = new Map<number, TableRow>(ids.map((id) => [id, { clubId: id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, form: [] }]));
  for (const f of [...fx].sort((a, b) => a.day - b.day)) {
    if (!f.result) continue; const h = m.get(f.home), a = m.get(f.away); if (!h || !a) continue; const { hg, ag } = f.result;
    for (const [r, x, y] of [[h, hg, ag], [a, ag, hg]] as const) { r.p++; r.gf += x; r.ga += y; r.gd = r.gf - r.ga; if (x > y) { r.w++; r.pts += 3; r.form.push('W'); } else if (x === y) { r.d++; r.pts++; r.form.push('D'); } else { r.l++; r.form.push('L'); } }
  }
  return [...m.values()].sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.clubId - b.clubId);
}
export const leagueTable = (s: Save, leagueId = s.clubs[s.clubId].leagueId) => tableFrom(s.leagues[leagueId].clubIds, compFixtures(s, 'L' + leagueId));
export const groupTable = (s: Save, g: number) => { const c = s.comps.CONT, ids = c.groups![g]; return tableFrom(ids, compFixtures(s, 'CONT').filter((f) => !f.knockout && ids.includes(f.home))); };
export const position = (s: Save, clubId = s.clubId) => leagueTable(s, s.clubs[clubId].leagueId).findIndex((r) => r.clubId === clubId) + 1;

/** Players ranked by a season stat inside one league (or all if null). */
export function leaders(s: Save, leagueId: number | null, stat: 'goals' | 'assists' | 'cleanSheets' | 'rating' | 'motm', n = 10): Player[] {
  const ok = leagueId == null ? null : new Set(s.leagues[leagueId].clubIds), all = Object.values(s.players).filter((p) => p.clubId != null && !p.academy && p.stats.apps > 0 && (!ok || ok.has(p.clubId)));
  const maxApps = Math.max(1, ...all.map((p) => p.stats.apps)), v = (p: Player) => (stat === 'rating' ? (p.stats.apps >= maxApps * 0.4 ? avgRating(p) : 0) : stat === 'cleanSheets' ? (p.pos === 'GK' ? p.stats.cleanSheets : 0) : p.stats[stat]);
  return all.filter((p) => v(p) > 0).sort((a, b) => v(b) - v(a) || a.stats.apps - b.stats.apps).slice(0, n);
}

// ---- building a season ----
const sat = (d: number) => { while (weekday(d) !== 6) d++; return d; }, wed = (d: number) => { while (weekday(d) !== 3) d++; return d; };
export function buildSeason(s: Save, contIds?: number[]) {
  const y = s.season; s.fixtures = {}; s.comps = {}; invalidate();
  const from = sat(dayOf(y, 8, 9)), to = dayOf(y + 1, 5, 20), skip = [dayOf(y, 9, 5), dayOf(y, 10, 8), dayOf(y, 11, 12), dayOf(y, 12, 23), dayOf(y, 12, 30), dayOf(y + 1, 3, 22)];
  let sats: number[] = []; for (let d = from; d <= to; d += 7) if (!skip.some((k) => d >= k && d < k + 7)) sats.push(d); sats = sats.slice(0, 30);
  for (const l of Object.values(s.leagues)) {
    const id = 'L' + l.id; s.comps[id] = { id, kind: 'league', name: l.name, short: l.short, nation: l.nation, clubIds: [...l.clubIds], groups: null, rounds: [], stage: 0, winner: null };
    const ids = shuffle(s, [...l.clubIds]), n = ids.length;
    for (let r = 0; r < n - 1; r++) for (let i = 0; i < n / 2; i++) {
      const a = i === 0 ? ids[n - 1] : ids[(r + i) % (n - 1)], b = ids[(r + n - 1 - i) % (n - 1)], flip = i === 0 ? r % 2 === 0 : i % 2 === 0, [h, aw] = flip ? [a, b] : [b, a];
      const mine = a === s.clubId || b === s.clubId, sun = (k: number) => (!mine && (i * 7 + r + k) % 8 < 3 ? 1 : 0);
      addFx(s, { compId: id, round: r + 1, label: `Matchday ${r + 1}`, day: sats[r] + sun(0), home: h, away: aw, neutral: false, knockout: false });
      addFx(s, { compId: id, round: r + n, label: `Matchday ${r + n}`, day: sats[r + n - 1] + sun(3), home: aw, away: h, neutral: false, knockout: false });
    }
  }
  const cupDays = [wed(dayOf(y, 9, 23)), wed(dayOf(y, 10, 28)), wed(dayOf(y, 12, 16)), wed(dayOf(y + 1, 2, 10)), sat(dayOf(y + 1, 5, 21))];
  for (const nat of LEAGUE_NATIONS) {
    const ids = Object.values(s.leagues).filter((l) => l.nation === nat).flatMap((l) => l.clubIds), id = 'CUP-' + nat;
    s.comps[id] = { id, kind: 'cup', name: CUP_NAMES[nat], short: 'CUP', nation: nat, clubIds: ids, groups: null, stage: 0, winner: null, rounds: ['Round of 32', 'Round of 16', 'Quarter-final', 'Semi-final', 'Final'].map((name, i) => ({ name, day: cupDays[i], fixtureIds: [] })) };
    drawRound(s, s.comps[id], ids);
  }
  const cont = contIds ?? LEAGUE_NATIONS.flatMap((nat, i) => [...Object.values(s.leagues).find((l) => l.nation === nat && l.tier === 1)!.clubIds].sort((a, b) => s.clubs[b].rep - s.clubs[a].rep).slice(0, i === 0 ? 4 : 3));
  const pots = [...cont].sort((a, b) => s.clubs[b].rep - s.clubs[a].rep), groups: number[][] = [[], [], [], []];
  for (let p = 0; p < 4; p++) { const four = pots.slice(p * 4, p * 4 + 4); let best: number[] = four, bs = 99; for (let t = 0; t < 12; t++) { const o = shuffle(s, [...four]), c = o.reduce((k, id, i) => k + groups[i].filter((q) => s.clubs[q].nation === s.clubs[id].nation).length, 0); if (c < bs) { bs = c; best = o; } } best.forEach((id, i) => groups[i].push(id)); }
  const gd = [dayOf(y, 9, 15), dayOf(y, 9, 29), dayOf(y, 10, 20), dayOf(y, 11, 3), dayOf(y, 11, 24), dayOf(y, 12, 8)].map((d) => wed(d)), order = [[0, 3, 1, 2], [2, 0, 3, 1], [0, 1, 2, 3], [1, 0, 3, 2], [0, 2, 1, 3], [3, 0, 2, 1]];
  s.comps.CONT = { id: 'CONT', kind: 'continental', name: CONTINENTAL_NAME, short: 'CON', nation: null, clubIds: cont, groups, stage: 0, winner: null, rounds: [['Quarter-final', wed(dayOf(y + 1, 2, 24))], ['Semi-final', wed(dayOf(y + 1, 4, 14))], ['Final', sat(dayOf(y + 1, 5, 28))]].map(([name, day]) => ({ name: name as string, day: day as number, fixtureIds: [] })) };
  groups.forEach((g, gi) => order.forEach((o, r) => { for (const k of [0, 2]) addFx(s, { compId: 'CONT', round: r + 1, label: `Group ${'ABCD'[gi]}, match ${r + 1}`, day: gd[r], home: g[o[k]], away: g[o[k + 1]], neutral: false, knockout: false }); }));
  // three pre-season friendlies for the user's club
  const me = s.clubs[s.clubId], opp = shuffle(s, Object.values(s.clubs).filter((c) => c.id !== me.id && c.leagueId !== me.leagueId && Math.abs(c.rep - me.rep) < 22)).slice(0, 3);
  opp.forEach((c, i) => addFx(s, { compId: 'FR', round: i + 1, label: 'Friendly', day: from - 21 + i * 7, home: i % 2 ? c.id : me.id, away: i % 2 ? me.id : c.id, neutral: false, knockout: false }));
}
function drawRound(s: Save, c: Competition, ids: number[]) {
  const r = c.rounds[c.stage], pool = shuffle(s, [...ids]); r.fixtureIds = [];
  for (let i = 0; i < pool.length; i += 2) { const final = pool.length === 2; r.fixtureIds.push(addFx(s, { compId: c.id, round: c.stage + 1, label: r.name, day: r.day, home: pool[i], away: pool[i + 1], neutral: final, knockout: true }).id); }
  if (c.stage > 0 && pool.includes(s.clubId)) { const f = s.fixtures[r.fixtureIds.find((x) => s.fixtures[x].home === s.clubId || s.fixtures[x].away === s.clubId)!], o = s.clubs[f.home === s.clubId ? f.away : f.home]; sendMail(s, { from: 'Competitions office', tag: 'competition', subject: `${c.name}: ${o.name} in the ${r.name.toLowerCase()}`, body: `The draw has been made. You play ${o.name} ${f.neutral ? 'on neutral ground' : f.home === s.clubId ? 'at home' : 'away'} on ${fmtDay(f.day)}.`, fixtureId: f.id, clubId: o.id }); }
}
export const winnerOf = (f: Fixture) => { const r = f.result!; return r.hg > r.ag || (r.hg === r.ag && r.pens && r.pens[0] > r.pens[1]) ? f.home : f.away; };
function advanceComps(s: Save) {
  for (const c of Object.values(s.comps)) {
    if (c.kind === 'league' || c.winner != null) continue;
    if (c.kind === 'continental' && c.stage === 0 && !c.rounds[0].fixtureIds.length) {
      if (compFixtures(s, 'CONT').every((f) => f.result)) { const q = [0, 1, 2, 3].map((g) => groupTable(s, g).slice(0, 2).map((r) => r.clubId)); drawRound(s, c, []); const r = c.rounds[0]; r.fixtureIds = [[0, 1], [1, 0], [2, 3], [3, 2]].map(([a, b]) => addFx(s, { compId: 'CONT', round: 7, label: r.name, day: r.day, home: q[a][0], away: q[b][1], neutral: false, knockout: true }).id); }
      continue;
    }
    const r = c.rounds[c.stage]; if (!r.fixtureIds.length || !r.fixtureIds.every((id) => s.fixtures[id].result)) continue;
    const win = r.fixtureIds.map((id) => winnerOf(s.fixtures[id]));
    if (c.stage === c.rounds.length - 1) { c.winner = win[0]; trophy(s, c.name, win[0], c.kind === 'continental' ? 30e6 : 6e6); } else { c.stage++; drawRound(s, c, win); }
  }
}
function trophy(s: Save, name: string, clubId: number, prize: number) {
  const c = s.clubs[clubId]; postNews(s, { headline: `${c.short} win the ${name}`, body: `${c.name} are ${seasonLabel(s.season)} ${name} winners.`, kind: 'award', clubId, big: clubId === s.clubId || s.comps['CUP-' + c.nation]?.name === name || name === CONTINENTAL_NAME });
  if (clubId === s.clubId) { s.manager.trophies.push({ season: s.season, name, clubId }); s.manager.rep = clamp(s.manager.rep + 6, 1, 100); s.manager.fanMood = clamp(s.manager.fanMood + 15, 0, 100); post(s, 'prize', prize, `${name} winners`); } else c.balance += prize;
}

// ---- results ----
export function applyResult(s: Save, f: Fixture, r: MatchResult) {
  f.result = r; const friendly = f.compId === 'FR', mine = f.home === s.clubId || f.away === s.clubId;
  if (!mine) r.events = [];
  if (!friendly) {
    for (const cid of [f.home, f.away]) for (const p of clubPlayers(s, cid)) if (p.suspended > 0) p.suspended--;
    const side = (id: number) => (s.players[id]?.clubId === f.home ? f.home : f.away);
    for (const k in r.ratings) { const p = s.players[k]; if (!p) continue; const st = p.stats, home = p.clubId === f.home, conc = home ? r.ag : r.hg; st.apps++; st.ratingSum += r.ratings[k]; if (conc === 0 && (r.minutes[k] ?? 0) >= 60) st.cleanSheets++; if (r.motm === p.id) st.motm++; }
    for (const g of r.goals) { if (g.kind !== 'own') s.players[g.playerId].stats.goals++; if (g.assistId != null) s.players[g.assistId].stats.assists++; }
    for (const c of r.cards) { const p = s.players[c.playerId]; if (c.red) { p.stats.reds++; p.suspended += pick(s, [1, 2, 2, 3]); } else { p.stats.yellows++; if (++p.yellowsRun >= 5) { p.yellowsRun = 0; p.suspended += 1; } } if (side(p.id) === s.clubId && p.suspended > 0) sendMail(s, { from: 'League discipline', tag: 'squad', subject: `${p.last} suspended`, body: `${fullName(p)} misses the next ${p.suspended === 1 ? 'match' : p.suspended + ' matches'}.`, playerId: p.id }); }
    for (const [cid, a, b] of [[f.home, r.hg, r.ag], [f.away, r.ag, r.hg]] as const) { const c = s.clubs[cid]; c.form.push(a > b ? 'W' : a < b ? 'L' : 'D'); if (c.form.length > 6) c.form.shift(); }
  }
  for (const i of r.injuries) { const p = s.players[i.playerId]; p.injury = { name: i.name, until: s.day + i.days }; if (p.clubId === s.clubId) sendMail(s, { from: 'Head physio', tag: 'medical', subject: `${p.last} out with a ${i.name}`, body: `${fullName(p)} picked up a ${i.name} and should be back around ${fmtDay(s.day + i.days)}.`, playerId: p.id }); }
  afterMatchPlayers(s, f, r);
  matchIncome(s, f);
  if (mine) {
    const m = s.manager, us = f.home === s.clubId ? r.hg : r.ag, them = f.home === s.clubId ? r.ag : r.hg;
    if (!friendly) { m.record[us > them ? 'w' : us < them ? 'l' : 'd']++; m.record.gf += us; m.record.ga += them; afterUserMatchBoard(s, f); }
    afterUserMatchPress(s, f);
  }
}
export const userFixtureToday = (s: Save) => fixturesOn(s, s.day).find((f) => !f.result && (f.home === s.clubId || f.away === s.clubId)) ?? null;
/** Play everything else scheduled today and move the cups on. */
export function completeMatchday(s: Save) {
  const f = fixturesOn(s, s.day).filter((x) => !x.result && x.home !== s.clubId && x.away !== s.clubId); for (const x of f) applyResult(s, x, quickSim(s, x));
  if (fixturesOn(s, s.day).every((x) => x.result)) advanceComps(s);
}
/** Record the user's match (live or instant), then finish the day's other games. */
export function finishUserMatch(s: Save, fixtureId: number, r?: MatchResult) { const f = s.fixtures[fixtureId]; if (f.result) return; applyResult(s, f, r ?? quickSim(s, f)); completeMatchday(s); }

/** Move the calendar on by one day. Returns why Continue must stop, or null to keep going. */
export function advanceDay(s: Save): Stop {
  const mine = userFixtureToday(s); if (mine) return { why: 'match', fixtureId: mine.id };
  completeMatchday(s);
  if (s.manager.boardTrust <= 0 && s.settings.sacking) return { why: 'sacked' };
  if (s.day >= SEASON_END(s.season)) return { why: 'season-end' };
  const top = s.mail[0]?.id ?? 0;
  s.day++; const wd = weekday(s.day), { d } = ymd(s.day);
  dailyPlayers(s); if (wd === 1) { weeklyTraining(s); weeklyFinance(s); }
  dailyTransfers(s); dailyAcademy(s); if (d === 1) { monthlyBoard(s); monthlyAwards(s); revalue(s); }
  const ws = windows(s.season); for (const [a, b] of ws) { if (s.day === a || s.day === b) postNews(s, { headline: s.day === a ? 'Transfer window opens' : 'Deadline day', body: s.day === a ? 'Clubs can register new players from today.' : 'Business closes at midnight.', kind: 'transfer', big: true }); }
  if (userFixtureToday(s)) return { why: 'match', fixtureId: userFixtureToday(s)!.id };
  const stop = s.mail.find((m) => m.id > top && m.stop && !m.answered); // newest first
  if (stop && allowed(s, stop.tag)) return { why: 'mail', mailId: stop.id };
  return null;
}
const allowed = (s: Save, tag: string) => { const x = s.settings.stops; return tag === 'transfer' ? x.offers : tag === 'academy' ? x.academy : tag === 'squad' ? x.contracts : x.mail; };
function revalue(s: Save) { for (const k in s.players) { const p = s.players[k]; p.value = calcValue(p, s.day, s.season); } }
function monthlyAwards(s: Save) {
  const l = s.clubs[s.clubId].leagueId, { m } = ymd(s.day); if (m >= 6 && m <= 9) return;
  const best = leaders(s, l, 'rating', 60).filter((p) => p.form.length >= 3).sort((a, b) => b.form.reduce((x, y) => x + y, 0) / b.form.length - a.form.reduce((x, y) => x + y, 0) / a.form.length)[0]; if (!best) return;
  postNews(s, { headline: `${best.last} is player of the month`, body: `${fullName(best)} of ${s.clubs[best.clubId!].name} takes the ${s.leagues[l].name} award.`, kind: 'award', playerId: best.id, clubId: best.clubId! }); if (best.clubId === s.clubId) best.morale = clamp(best.morale + 6, 0, 100);
}

// ---- season end ----
export interface SeasonSummary { season: number; pos: number; table: TableRow[]; promoted: boolean; relegated: boolean; trophies: string[]; awards: Save['awards'] }
/** Close the season: prizes, awards, history. Call once, show the summary, then call startNextSeason. */
export function closeSeason(s: Save): SeasonSummary {
  const done = s.awards.some((a) => a.season === s.season), me = s.clubs[s.clubId], lg = s.leagues[me.leagueId], table = leagueTable(s, lg.id), pos = table.findIndex((r) => r.clubId === me.id) + 1;
  if (!done) {
    for (const l of Object.values(s.leagues)) { const t = leagueTable(s, l.id); s.comps['L' + l.id].winner = t[0].clubId; s.pastTables.push({ season: s.season, leagueId: l.id, rows: t.map((r) => ({ clubId: r.clubId, pts: r.pts })) }); t.forEach((r, i) => { if (r.clubId === s.clubId) post(s, 'prize', l.prize[i], `${ordinal(i + 1)} in the ${l.name}`); else s.clubs[r.clubId].balance += l.prize[i]; }); trophy(s, l.name, t[0].clubId, 0); }
    const aw = (name: string, p: Player | undefined, label: string, v: string) => { if (p) s.awards.push({ season: s.season, name, playerId: p.id, clubId: p.clubId, label: fullName(p), note: v }); };
    const g = leaders(s, lg.id, 'goals', 1)[0], a = leaders(s, lg.id, 'assists', 1)[0], c = leaders(s, lg.id, 'cleanSheets', 1)[0], b = leaders(s, lg.id, 'rating', 1)[0], y = leaders(s, lg.id, 'rating', 200).find((p) => (s.day - p.born) / 365.25 < 21.9);
    aw('Top scorer', g, 'goals', `${g?.stats.goals} goals`); aw('Most assists', a, 'assists', `${a?.stats.assists} assists`); aw('Safest hands', c, 'cs', `${c?.stats.cleanSheets} clean sheets`); aw('Player of the season', b, 'r', b ? `${avgRating(b).toFixed(2)} average` : ''); aw('Young player of the season', y, 'r', y ? `${avgRating(y).toFixed(2)} average` : '');
    const mine = clubPlayers(s, s.clubId).filter((p) => p.stats.apps >= 8).sort((p, q) => avgRating(q) - avgRating(p))[0]; aw('Your player of the season', mine, 'r', mine ? `${avgRating(mine).toFixed(2)} average` : '');
    const row = table[pos - 1], ms: ManagerSeason = { season: s.season, clubId: me.id, leagueId: lg.id, pos, w: row.w, d: row.d, l: row.l, gf: row.gf, ga: row.ga, trophies: s.manager.trophies.filter((t) => t.season === s.season).map((t) => t.name) }; s.manager.seasons.push(ms);
    seasonReview(s, pos);
  }
  return { season: s.season, pos, table, promoted: lg.tier === 2 && pos <= lg.promoted, relegated: lg.tier === 1 && pos > table.length - lg.relegated, trophies: s.manager.trophies.filter((t) => t.season === s.season).map((t) => t.name), awards: s.awards.filter((a) => a.season === s.season) };
}
export function startNextSeason(s: Save) {
  const contIds: number[] = [];
  LEAGUE_NATIONS.forEach((nat, i) => {
    const [a, b] = [1, 2].map((t) => Object.values(s.leagues).find((l) => l.nation === nat && l.tier === t)!), ta = leagueTable(s, a.id).map((r) => r.clubId), tb = leagueTable(s, b.id).map((r) => r.clubId);
    contIds.push(...ta.slice(0, i === 0 ? 4 : 3)); const down = ta.slice(-a.relegated), up = tb.slice(0, b.promoted);
    ta.forEach((id, k) => drift(s.clubs[id], 84 - k * 2)); tb.forEach((id, k) => drift(s.clubs[id], 54 - k));
    a.clubIds = [...ta.slice(0, -a.relegated), ...up]; b.clubIds = [...down, ...tb.slice(b.promoted)]; for (const id of up) { s.clubs[id].leagueId = a.id; s.clubs[id].rep += 4; } for (const id of down) { s.clubs[id].leagueId = b.id; s.clubs[id].rep -= 4; }
  });
  for (const k in s.players) { const p = s.players[k]; if (p.stats.apps && p.clubId != null) p.history.push({ ...p.stats, season: s.season, clubId: p.clubId, ovr: p.ovr }); p.stats = emptyStats(); p.form = []; p.yellowsRun = 0; p.suspended = 0; }
  seasonContracts(s); seasonAgeing(s); seasonAcademy(s); touchSquads();
  s.season++; s.day = SEASON_START(s.season);
  for (const k in s.players) { const p = s.players[k]; p.seasonStartOvr = p.ovr; p.fitness = 100; p.sharpness = Math.min(p.sharpness, 55); }
  for (const c of Object.values(s.clubs)) c.form = [];
  revalue(s); seasonFinance(s); buildSeason(s, contIds); newObjectives(s);
  postNews(s, { headline: `${seasonLabel(s.season)} starts here`, body: 'New fixtures are out and the transfer window is open.', kind: 'feature', big: true });
}
const drift = (c: Club, target: number) => { c.rep = clamp(Math.round((c.rep + (target - c.rep) * 0.14) * 10) / 10, 15, 97); };
