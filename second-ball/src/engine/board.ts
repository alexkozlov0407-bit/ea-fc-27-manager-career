import type { Club, Fixture, Objective, Save } from './types';
import { autoPick, newTactic } from './tactics';
import { clubPlayers, touchSquads, userSquad } from './ratings';
import { compFixtures, invalidate, leagueTable } from './season';
import { onMail, postNews, sendMail } from './inbox';
import { closeAcademy, initAcademy } from './academy';
import { moodChange, office, playerWages, refreshStaffMarket, setBudgets, trustChange } from './finance';
import { ageOn, clamp, chance, money, nice, ordinal, pick, seasonLabel, shuffle } from './util';

// ---- objectives ----
const repRank = (s: Save, c: Club) => 1 + s.leagues[c.leagueId].clubIds.filter((id) => s.clubs[id].rep > c.rep).length;
const CUP_STEPS = ['the first round', 'the round of 16', 'the quarter-finals', 'the semi-finals', 'the final'], CONT_STEPS = ['the group', 'the quarter-finals', 'the semi-finals', 'the final'];
function leagueText(tier: number, t: number, name: string) { return t === 1 ? `Win the ${name}` : tier === 1 ? (t <= 4 ? `Finish in the top ${t} for a Continental Shield place` : t <= 8 ? `Finish in the top half` : `Stay up: ${ordinal(t)} or better`) : t <= 3 ? `Win promotion: finish in the top ${t}` : t <= 8 ? `Push for promotion: ${ordinal(t)} or better` : `Finish ${ordinal(t)} or better`; }
export function newObjectives(s: Save) {
  const c = s.clubs[s.clubId], l = s.leagues[c.leagueId], r = repRank(s, c), O = office(s), out: Objective[] = []; O.expected = r;
  const add = (kind: Objective['kind'], text: string, target: number, weight: 1 | 2 | 3) => out.push({ id: kind, kind, text, target, progress: 0, weight, state: 'open' });
  const t = l.tier === 1 ? (r <= 2 ? 2 : r <= 4 ? 4 : r <= 8 ? 8 : 13) : r <= 2 ? 3 : r <= 6 ? 6 : r <= 11 ? 9 : 12; add('league', leagueText(l.tier, r === 1 ? 1 + (l.tier === 2 ? 1 : 0) : t, l.name), r === 1 ? (l.tier === 2 ? 2 : 1) : t, 3);
  const cup = s.comps['CUP-' + c.nation], ct = c.rep > 78 ? 4 : c.rep > 60 ? 3 : 2; if (cup) add('cup', `Reach ${CUP_STEPS[ct - 1]} of the ${cup.name}`, ct, c.rep > 78 ? 2 : 1);
  if (s.comps.CONT?.clubIds.includes(c.id)) { const k = c.rep > 86 ? 3 : 2; add('continental', `Reach ${CONT_STEPS[k - 1]} of the Continental Shield`, k, 2); }
  const optional = shuffle(s, ['finance', 'youth', 'style'] as const).slice(0, 2);
  if (optional.includes('finance')) { const b = nice(Math.max(1e6, c.balance * 0.85)); add('finance', `End the season with ${money(b)} in the bank`, b, c.balance < 5e6 ? 2 : 1); }
  if (optional.includes('youth')) { const n = c.facilities.youth >= 7 ? 60 : 40; add('youth', `Give ${n} appearances to players aged 21 or under`, n, 1); }
  if (optional.includes('style')) { const g = r <= 3 ? 60 : r <= 8 ? 48 : 38; add('style', `Score ${g} league goals`, g, 1); }
  s.objectives = out; trackObjectives(s); if (!s.staffMarket.length) refreshStaffMarket(s);
}
export function trackObjectives(s: Save, final = false) {
  const c = s.clubs[s.clubId], table = leagueTable(s), row = table.find((r) => r.clubId === c.id)!;
  for (const o of s.objectives) {
    if (o.kind === 'league') o.progress = row.p ? table.indexOf(row) + 1 : 0;
    if (o.kind === 'cup' || o.kind === 'continental') { const comp = s.comps[o.kind === 'cup' ? 'CUP-' + c.nation : 'CONT']; if (!comp) continue; const mine = compFixtures(s, comp.id).filter((f) => f.home === c.id || f.away === c.id), names = comp.rounds.map((r) => r.name), base = o.kind === 'cup' ? 1 : 2; o.progress = comp.winner === c.id ? names.length + base : Math.max(mine.length ? 1 : 0, ...mine.filter((f) => f.knockout).map((f) => names.indexOf(f.label) + base)); const out = mine.length > 0 && comp.winner == null && !mine.some((f) => !f.result) && (o.kind === 'cup' || comp.rounds[0].fixtureIds.length > 0); if (out && o.progress < o.target && o.state === 'open') o.state = 'failed'; }
    if (o.kind === 'finance') o.progress = c.balance; if (o.kind === 'youth') o.progress = userSquad(s).filter((p) => ageOn(p.born, s.day) <= 21).reduce((n, p) => n + p.stats.apps, 0); if (o.kind === 'style') o.progress = row.gf;
    const ok = o.kind === 'league' ? row.p > 0 && o.progress <= o.target : o.progress >= o.target; if (final) o.state = ok ? 'met' : 'failed'; else if (ok && o.kind !== 'league' && o.kind !== 'finance') o.state = 'met';
  }
}

// ---- match by match ----
/** Chance-like expectation (0-1) of taking the points, from reputation and venue. */
export function expectation(s: Save, f: Fixture) { const h = f.home === s.clubId, a = s.clubs[s.clubId], b = s.clubs[h ? f.away : f.home]; return 1 / (1 + Math.exp(-(a.rep - b.rep + (f.neutral ? 0 : h ? 5 : -5)) / 13)); }
export function afterUserMatchBoard(s: Save, f: Fixture) {
  const r = f.result!, h = f.home === s.clubId, a = h ? r.hg : r.ag, b = h ? r.ag : r.hg, opp = s.clubs[h ? f.away : f.home], e = expectation(s, f), got = a > b ? 1 : a === b ? (r.pens ? ((h ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0]) ? 0.8 : 0.3) : 0.45) : 0;
  const rival = s.clubs[s.clubId].rivals.includes(opp.id), hard = [0.75, 1, 1.15, 1.3][s.settings.difficulty - 1], d = got - e, heavy = Math.abs(a - b) >= 4 ? Math.sign(a - b) * 0.8 : 0, note = `${a > b ? 'Beat' : a < b ? 'Lost to' : 'Drew with'} ${opp.short} ${a}-${b}`;
  trustChange(s, d * 4.6 * (d < 0 ? hard : 1) + heavy * 0.6, note); moodChange(s, (d * 6 + heavy) * (rival ? 1.6 : 1), note + (rival ? ', the derby' : '')); s.manager.rep = clamp(s.manager.rep + d * 0.22, 1, 99); trackObjectives(s); warn(s);
}
function warn(s: Save) { const O = office(s), t = s.manager.boardTrust; if (!s.settings.sacking || t > 24 || s.day - O.warned < 35) return; O.warned = s.day; sendMail(s, { from: 'The chair', tag: 'board', stop: true, subject: t < 12 ? 'Your job is on the line' : 'We need to talk', body: t < 12 ? 'I will be direct. One or two more bad results and we will make a change.' : 'This is not what we agreed in the summer. The board still backs you today, but results have to turn soon.', actions: [{ id: 'board.fight', label: 'Promise a response' }, { id: 'board.calm', label: 'Ask for time' }] }); }
onMail('board.fight', (s) => { trustChange(s, 4, 'Promised the board a response'); for (const p of userSquad(s)) p.morale = clamp(p.morale + 3, 0, 100); return 'The board takes you at your word. The squad heard about it too.'; });
onMail('board.calm', (s) => { const ok = chance(s, 0.3 + s.manager.rep / 200); trustChange(s, ok ? 7 : -2, ok ? 'Given time by the board' : 'Asked for time and was refused'); return ok ? 'They agree to give you time.' : 'The chair was not impressed.'; });

export function monthlyBoard(s: Save) {
  trackObjectives(s); const c = s.clubs[s.clubId], table = leagueTable(s), row = table.find((r) => r.clubId === c.id)!, pos = table.indexOf(row) + 1, lg = s.objectives.find((o) => o.kind === 'league'), lines: string[] = []; let d = 0;
  if (row.p >= 3 && lg) { const x = clamp((lg.target - pos) * 0.7, -5, 4); d += x; lines.push(pos <= lg.target ? `${ordinal(pos)} in the league, inside the target of ${ordinal(lg.target)}.` : `${ordinal(pos)} in the league. The target is ${ordinal(lg.target)}.`); }
  const bill = playerWages(s); if (bill > c.wageBudget * 1.05) { d -= 1.5; lines.push(`The wage bill is ${money(bill - c.wageBudget)} a week over budget.`); } if (c.balance < 0) { d -= 2.5; lines.push(`The club is ${money(-c.balance)} overdrawn.`); }
  for (const o of s.objectives) if (o.state === 'met' && o.kind !== 'league') lines.push(`Done: ${o.text.toLowerCase()}.`); else if (o.state === 'failed') lines.push(`Missed: ${o.text.toLowerCase()}.`);
  if (s.manager.fanMood < 30) { d -= 1; lines.push('The supporters are restless.'); } else if (s.manager.fanMood > 78) { d += 1; lines.push('The supporters are right behind you.'); }
  if (lines.length) { trustChange(s, d, 'Monthly review'); if (row.p >= 3) sendMail(s, { from: 'The chair', tag: 'board', subject: `Monthly review: ${d > 0.5 ? 'pleased' : d < -0.5 ? 'concerned' : 'steady'}`, body: `${lines.join('\n')}\n\nBoard trust ${d > 0 ? 'up' : d < 0 ? 'down' : 'unchanged'}${d ? ` ${Math.abs(d).toFixed(1)}` : ''}, now ${Math.round(s.manager.boardTrust)} out of 100.` }); }
  warn(s); market(s);
}

// ---- the managerial market ----
export const jobWage = (c: Club) => nice(2500 + Math.pow(c.rep / 100, 3) * 160000);
/** How keen a club would be on you, 0-1. */
export const interest = (s: Save, c: Club) => clamp(0.5 + (s.manager.rep + 8 - c.rep * 0.75) / 34, 0, 0.95);
function offer(s: Save, c: Club) { if (s.jobOffers.some((j) => j.clubId === c.id)) return; const w = jobWage(c); s.jobOffers.push({ clubId: c.id, day: s.day, expires: s.day + 21, wage: w }); const pos = leagueTable(s, c.leagueId).findIndex((r) => r.clubId === c.id) + 1; sendMail(s, { from: c.name, tag: 'job', stop: true, clubId: c.id, subject: `${c.name} want you as manager`, body: `We are ${ordinal(pos)} in the ${s.leagues[c.leagueId].name} and looking for a new manager. The job pays ${money(w)} a week, with ${money(c.transferBudget)} to spend. We need an answer within three weeks. Taking it means leaving ${s.clubs[s.clubId].name} today.`, actions: [{ id: 'job.accept', label: `Take the ${c.short} job` }, { id: 'job.decline', label: 'Turn it down' }] }); }
function market(s: Save) {
  const O = office(s); s.jobOffers = s.jobOffers.filter((j) => j.expires > s.day); O.vacancies = O.vacancies.filter((v) => s.day - v.day < 70 && v.clubId !== s.clubId);
  const bad = Object.values(s.clubs).filter((c) => c.id !== s.clubId && !O.vacancies.some((v) => v.clubId === c.id)).map((c) => { const t = leagueTable(s, c.leagueId), i = t.findIndex((r) => r.clubId === c.id); return { c, gap: t[i].p >= 6 ? i + 1 - repRank(s, c) : 0 }; }).filter((x) => x.gap >= 5).sort((a, b) => b.gap - a.gap).slice(0, 10);
  for (const { c } of shuffle(s, bad).slice(0, 3)) { O.vacancies.push({ clubId: c.id, day: s.day, applied: false }); postNews(s, { headline: `${c.short} part with their manager`, body: `${c.name} are below where they expected to be and the job is open.`, kind: 'manager', clubId: c.id }); }
  const mine = s.clubs[s.clubId], want = O.vacancies.map((v) => s.clubs[v.clubId]).filter((c) => c.rep > mine.rep - 4 && interest(s, c) > 0.55); if (want.length && chance(s, 0.22)) offer(s, pick(s, want));
}
export function applyForJob(s: Save, clubId: number): string { const v = office(s).vacancies.find((x) => x.clubId === clubId); if (!v) return 'The job has gone.'; if (v.applied) return 'They have already given you an answer.'; v.applied = true; if (!chance(s, interest(s, s.clubs[clubId]))) return `${s.clubs[clubId].short} are looking for someone with a bigger name.`; offer(s, s.clubs[clubId]); return `${s.clubs[clubId].short} have made you an offer.`; }
export function declineJob(s: Save, clubId: number) { s.jobOffers = s.jobOffers.filter((j) => j.clubId !== clubId); const m = s.mail.find((x) => x.tag === 'job' && x.clubId === clubId && !x.answered && x.actions); if (m) { m.answered = 'Turned down'; m.read = true; } }
/** Three clubs willing to take you on after the sack. Stable until one is taken. */
export function rescueOffers(s: Save): Save['jobOffers'] {
  s.jobOffers = s.jobOffers.filter((j) => j.clubId !== s.clubId); if (s.jobOffers.length >= 3) return s.jobOffers.slice(0, 3); const mine = s.clubs[s.clubId].rep, have = new Set(s.jobOffers.map((j) => j.clubId));
  const pool = Object.values(s.clubs).filter((c) => c.id !== s.clubId && !have.has(c.id) && c.rep < mine + 2).sort((a, b) => Math.abs(a.rep - (mine - 6)) - Math.abs(b.rep - (mine - 6))).slice(0, 18);
  for (const c of shuffle(s, pool.length >= 3 ? pool : Object.values(s.clubs).filter((c) => c.id !== s.clubId && !have.has(c.id)).sort((a, b) => a.rep - b.rep).slice(0, 8)).slice(0, 3 - s.jobOffers.length)) s.jobOffers.push({ clubId: c.id, day: s.day, expires: s.day + 60, wage: jobWage(c) }); return s.jobOffers.slice(0, 3);
}
onMail('job.accept', (s, m) => { const j = s.jobOffers.find((x) => x.clubId === m.clubId); if (!j) return 'The offer has lapsed'; takeJob(s, j.clubId); return `You are the new manager of ${s.clubs[s.clubId].name}`; });
onMail('job.decline', (s, m) => { s.jobOffers = s.jobOffers.filter((x) => x.clubId !== m.clubId); trustChange(s, 2, 'Turned down another club'); return 'Turned down. Your board noticed.'; });

/** User changes club (job offer accepted or a new job after the sack). */
export function takeJob(s: Save, clubId: number) {
  const old = s.clubs[s.clubId], c = s.clubs[clubId], O = office(s), sacked = s.manager.boardTrust <= 0, wage = s.jobOffers.find((j) => j.clubId === clubId)?.wage ?? jobWage(c); if (old.id === clubId) return;
  closeAcademy(s); for (const p of userSquad(s)) { p.promise = null; } autoPick(s, old.tactic, clubPlayers(s, old.id)); O.projects.forEach((p) => { old.facilities[p.kind] = p.to; if (p.kind === 'stadium') old.capacity += p.seats; });
  for (const m of s.mail) if (m.actions && !m.answered && m.clubId !== clubId) { m.answered = 'Lapsed when you left'; m.read = true; }
  const st = O.stints[O.stints.length - 1]; if (st) { st.to = s.day; st.why = sacked ? 'Sacked' : `Left for ${c.short}`; } const stints = [...O.stints, { clubId, from: s.day, to: null, why: '' }];
  for (const k in s.fixtures) { const f = s.fixtures[k]; if (f.compId === 'FR' && !f.result && (f.home === old.id || f.away === old.id)) delete s.fixtures[k]; }
  s.clubId = clubId; s.name = c.name; s.deals = []; s.ledger = []; s.jobOffers = []; s.objectives = []; s.pressPending = null; s.office = undefined; const N = office(s); N.stints = stints; N.vacancies = O.vacancies.filter((v) => v.clubId !== clubId);
  touchSquads(); invalidate(); for (const p of clubPlayers(s, clubId)) p.promise = null;
  s.tactics = [newTactic('a', 'Plan A', c.tactic.formation, 'even-keel'), newTactic('b', 'Chasing a goal', '4-2-4', 'swarm'), newTactic('c', 'Protect the lead', '5-3-2', 'low-block')]; s.activeTactic = 'a'; for (const t of s.tactics) autoPick(s, t, userSquad(s));
  Object.assign(s.manager, { wage, boardTrust: 62, fanMood: 56 }); if (sacked) s.manager.rep = clamp(s.manager.rep - 6, 1, 99); if (c.transferBudget < 1e5) setBudgets(s, c); initAcademy(s); refreshStaffMarket(s); newObjectives(s);
  postNews(s, { headline: `${c.short} appoint ${s.manager.name}`, body: `${s.manager.name} takes charge of ${c.name}${sacked ? ` after leaving ${old.name}` : `, leaving ${old.name} behind`}.`, kind: 'manager', clubId, big: true });
  sendMail(s, { from: 'The chair', tag: 'board', clubId, subject: `Welcome to ${c.name}`, body: `Good to have you. Your targets are in the office, the squad is yours to pick, and ${money(c.transferBudget)} is set aside for transfers.` });
}

// ---- end of season ----
export function seasonReview(s: Save, pos: number) {
  trackObjectives(s, true); let d = 0; const lines = s.objectives.map((o) => { const v = o.state === 'met' ? [3, 6, 10][o.weight - 1] : -[2, 5, 11][o.weight - 1] * (o.kind === 'league' ? clamp((o.progress - o.target) / 4, 0.4, 1.4) : 1); d += v; return `${o.state === 'met' ? 'Met' : 'Missed'}: ${o.text}.`; });
  trustChange(s, d, `${seasonLabel(s.season)} season review`); s.manager.rep = clamp(s.manager.rep + d * 0.16, 1, 99); const raise = d > 5; if (raise) s.manager.wage = nice(s.manager.wage * 1.12); s.manager.boardTrust = s.manager.boardTrust > 0 ? clamp(s.manager.boardTrust + (58 - s.manager.boardTrust) * 0.2, 1, 100) : 0;
  sendMail(s, { from: 'The chair', tag: 'board', subject: `${seasonLabel(s.season)} review: ${ordinal(pos)} in the ${s.leagues[s.clubs[s.clubId].leagueId].name}`, body: `${lines.join('\n')}\n\n${d > 5 ? `An excellent season. Your wage goes up to ${money(s.manager.wage)} a week.` : d > -5 ? 'A fair season. We go again.' : 'Below what we asked for. Next season has to be better.'}` });
}
export const interestWord = (n: number) => (n > 0.75 ? 'Very keen' : n > 0.5 ? 'Interested' : n > 0.25 ? 'Unsure' : 'Unlikely');
