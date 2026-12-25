import type { Fixture, Player, Save } from './types';
import { clubPlayers, fullName } from './ratings';
import { postNews } from './inbox';
import { clamp, ordinal } from './util';

export interface Effect { squad?: number; fans?: number; board?: number; player?: number }
export interface Answer { id: string; text: string; fx: Effect; line: string } // line = what the paper prints
export interface Question { id: string; who: string; text: string; playerId?: number; answers: Answer[] }
const PAPERS = ['The Evening Whistle', 'Terrace Weekly', 'Radio Touchline', 'The Back Page', 'Final Third Daily', 'Matchday Wire'];
const view = (s: Save, f: Fixture) => { const h = f.home === s.clubId, r = f.result!, us = h ? r.hg : r.ag, them = h ? r.ag : r.hg; return { h, us, them, gd: us - them, opp: s.clubs[h ? f.away : f.home], won: us > them || (us === them && !!r.pens && (h ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0])), drew: us === them && !r.pens }; };
const run = (s: Save, k: 'W' | 'L') => { let n = 0; const fm = s.clubs[s.clubId].form; for (let i = fm.length - 1; i >= 0 && fm[i] === k; i--) n++; return n; };
/** Only matches with a story get a press conference. */
export function afterUserMatchPress(s: Save, f: Fixture) {
  s.pressPending = null; if (f.compId === 'FR' || !f.result) return;
  const v = view(s, f), derby = s.clubs[s.clubId].rivals.includes(v.opp.id), gap = v.opp.rep - s.clubs[s.clubId].rep, w = run(s, 'W'), l = run(s, 'L');
  if (Math.abs(v.gd) >= 3 || derby || (f.knockout && f.round >= 3) || (v.won && gap > 14) || (!v.won && !v.drew && gap < -14) || (w >= 3 && w % 2) || l === 3 || l === 5) s.pressPending = f.id;
}
export function questions(s: Save, fixtureId: number): Question[] {
  const f = s.fixtures[fixtureId]; if (!f?.result) return []; const v = view(s, f), r = f.result, me = s.clubs[s.clubId], who = (i: number) => PAPERS[(fixtureId + i * 2) % PAPERS.length], out: Question[] = [];
  const derby = me.rivals.includes(v.opp.id), sc = `${v.us}-${v.them}`;
  out.push(v.won
    ? { id: 'result', who: who(0), text: derby ? `You beat ${v.opp.short} ${sc}. What does that do for this town?` : v.gd >= 3 ? `${sc} against ${v.opp.short}. Was that as good as it looked from up here?` : `A ${sc} win over ${v.opp.short}. What decided it?`, answers: [
      { id: 'a', text: 'The players deserve every bit of the credit.', fx: { squad: 4, fans: 1 }, line: `${me.short} boss hands the credit to the dressing room` },
      { id: 'b', text: 'Good, but I saw plenty we can fix.', fx: { board: 2, squad: -1 }, line: `"Plenty to fix": no easy praise after ${sc} win` },
      { id: 'c', text: 'This crowd dragged us over the line.', fx: { fans: 5 }, line: `Manager thanks the home end after beating ${v.opp.short}` }] }
    : v.drew
      ? { id: 'result', who: who(0), text: `${sc} with ${v.opp.short}. A point gained or two dropped?`, answers: [
        { id: 'a', text: 'A point gained. We stuck at it.', fx: { squad: 3, fans: -1 }, line: `${me.short} happy to take a point` }, { id: 'b', text: 'Two dropped. We are better than that.', fx: { squad: -2, board: 2, fans: 1 }, line: `"We are better than that": frustration after ${sc} draw` }, { id: 'c', text: 'Ask me again in May.', fx: {}, line: 'Manager plays a straight bat after draw' }] }
      : { id: 'result', who: who(0), text: derby ? `Losing ${sc} to ${v.opp.short} hurts more than most. What do you say to supporters?` : v.gd <= -3 ? `${sc}. How do you explain that?` : `Beaten ${sc} by ${v.opp.short}. Where did it go wrong?`, answers: [
        { id: 'a', text: 'That one is on me. I picked the team.', fx: { squad: 5, board: -3, fans: 1 }, line: `"That one is on me": manager shields players after defeat` }, { id: 'b', text: 'Some of them need to look in the mirror.', fx: { squad: -6, fans: 3, board: 1 }, line: `${me.short} players called out after ${sc} loss` }, { id: 'c', text: 'We go again. Nothing more to say.', fx: { squad: 1, fans: -2 }, line: 'Short answers after a long afternoon' }] });
  // a player worth asking about
  const mine = Object.keys(r.ratings).map((k) => s.players[+k]).filter((p): p is Player => !!p && p.clubId === s.clubId), goals = (p: Player) => r.goals.filter((g) => g.playerId === p.id && g.kind !== 'own').length;
  const star = [...mine].sort((a, b) => goals(b) - goals(a) || r.ratings[b.id] - r.ratings[a.id])[0], poor = [...mine].sort((a, b) => r.ratings[a.id] - r.ratings[b.id])[0], red = r.cards.find((c) => c.red && s.players[c.playerId]?.clubId === s.clubId);
  if (red) { const p = s.players[red.playerId]; out.push({ id: 'red', who: who(1), playerId: p.id, text: `${p.last} was sent off after ${red.min} minutes. Will there be a punishment?`, answers: [{ id: 'a', text: 'We will deal with it behind closed doors.', fx: { player: 2, squad: 1 }, line: `${p.last} red card to be handled in private` }, { id: 'b', text: 'They let everyone down and they know it.', fx: { player: -10, fans: 2, board: 1 }, line: `"They let everyone down": ${p.last} criticised` }, { id: 'c', text: 'It was never a red card.', fx: { player: 6, board: -1, fans: 2 }, line: `Manager defends ${p.last} and questions the referee` }] }); }
  else if (v.won && star) out.push({ id: 'star', who: who(1), playerId: star.id, text: goals(star) >= 2 ? `${goals(star)} goals for ${fullName(star)}. How far can they go?` : `${fullName(star)} looked a class apart. Your thoughts?`, answers: [{ id: 'a', text: 'As far as they want. A special player.', fx: { player: 9, fans: 2, squad: -1 }, line: `"A special player": high praise for ${star.last}` }, { id: 'b', text: 'Nobody does it without the ten around them.', fx: { squad: 3, player: -2 }, line: `${star.last} shines, but manager points to the team` }, { id: 'c', text: 'I expect that every week, and they know it.', fx: { player: 2, board: 1 }, line: `${star.last} told to do it again next week` }] });
  else if (poor && r.ratings[poor.id] < 6) out.push({ id: 'poor', who: who(1), playerId: poor.id, text: `${fullName(poor)} had a difficult time out there. Is that place in the side safe?`, answers: [{ id: 'a', text: 'They have my full backing.', fx: { player: 8, fans: -1 }, line: `${poor.last} gets the manager's backing` }, { id: 'b', text: 'Nobody has a guaranteed shirt here.', fx: { player: -4, squad: 1, board: 1 }, line: `${poor.last} warned over a starting place` }, { id: 'c', text: 'I will not discuss individuals.', fx: {}, line: `No comment on ${poor.last}` }] });
  const w = run(s, 'W'), l = run(s, 'L'), pos = position3(s);
  if (l >= 3) out.push({ id: 'run', who: who(2), text: `${l} defeats in a row now. Is your job safe?`, answers: [{ id: 'a', text: 'I have the board\'s trust and we will turn it.', fx: { board: 2, squad: 1 }, line: 'Under-pressure manager says results will turn' }, { id: 'b', text: 'Judge me at the end of the season.', fx: { fans: -2, board: -1, squad: 2 }, line: '"Judge me in May"' }, { id: 'c', text: 'That is a question for somebody else.', fx: { board: -2 }, line: 'Manager bats away job questions' }] });
  else if (w >= 3) out.push({ id: 'run', who: who(2), text: `${w} wins on the spin and ${ordinal(pos)} in the table. What is the target?`, answers: [{ id: 'a', text: 'Why not go for the lot?', fx: { fans: 5, squad: 3, board: -1 }, line: `"Go for the lot": ${me.short} aim high` }, { id: 'b', text: 'The next match. That is all.', fx: { board: 1, squad: 1 }, line: 'One game at a time, says manager' }, { id: 'c', text: 'We have not achieved anything yet.', fx: { board: 2, fans: -1 }, line: `${me.short} keep their feet on the ground` }] });
  return out;
}
// small local table lookup, so this module does not import season.ts (which imports it)
function position3(s: Save) { const l = s.leagues[s.clubs[s.clubId].leagueId], pts = new Map(l.clubIds.map((i) => [i, 0])); for (const k in s.fixtures) { const f = s.fixtures[k]; if (f.compId !== 'L' + l.id || !f.result) continue; const d = f.result.hg - f.result.ag, g = (id: number, n: number) => pts.set(id, pts.get(id)! + n); g(f.home, (d > 0 ? 3 : d ? 0 : 1) + d / 100); g(f.away, (d < 0 ? 3 : d ? 0 : 1) - d / 100); } return [...pts.entries()].sort((a, b) => b[1] - a[1]).findIndex(([i]) => i === s.clubId) + 1; }
export function answer(s: Save, q: Question, a: Answer) {
  const c = (v: number, d = 0) => clamp(v + d, 0, 100), m = s.manager; for (const p of clubPlayers(s, s.clubId)) p.morale = c(p.morale, a.fx.squad);
  m.fanMood = c(m.fanMood, a.fx.fans); m.boardTrust = c(m.boardTrust, a.fx.board); if (q.playerId && a.fx.player) s.players[q.playerId].morale = c(s.players[q.playerId].morale, a.fx.player);
}
/** Close the press room and print the loudest answer. */
export function endPress(s: Save, given: { q: Question; a: Answer }[]) {
  s.pressPending = null; if (!given.length) { s.manager.fanMood = clamp(s.manager.fanMood - 2, 0, 100); postNews(s, { headline: `${s.clubs[s.clubId].short} manager skips the press`, body: 'Reporters were left with an empty chair.', kind: 'manager', clubId: s.clubId }); return; }
  const w = (a: Answer) => Object.values(a.fx).reduce((t: number, x) => t + Math.abs(x ?? 0), 0), top = [...given].sort((x, y) => w(y.a) - w(x.a))[0];
  postNews(s, { headline: top.a.line, body: given.map((g) => `Asked by ${g.q.who}: "${g.q.text}" The reply: "${g.a.text}"`).join('\n\n'), kind: 'manager', clubId: s.clubId, playerId: top.q.playerId });
}
