import { expect, test } from 'vitest';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { advanceDay, closeSeason, finishUserMatch, startNextSeason, position } from '../src/engine/season';
import { academySquad, clubPlayers } from '../src/engine/ratings';
import { promoteYouth, sendScout, signProspect, hireScout, youthRange } from '../src/engine/academy';
import { office, playerWages, startUpgrade, requestFunds, hireStaff, projectedGate } from '../src/engine/finance';
import { rescueOffers, takeJob } from '../src/engine/board';
import type { Save } from '../src/engine/types';

const make = (club: number, sacking = false, seed = 7) => { const s = createWorld(seed); startCareer(s, club, { name: 'T', nat: 'ENG' }, { ...defaultSettings(), sacking }); return s; };
const season = (s: Save, each?: () => void) => { for (let g = 0; g < 900; g++) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); if (st?.why === 'season-end' || st?.why === 'sacked') return st.why; each?.(); } throw new Error('stuck'); };
const out: string[] = []; const log = (...a: unknown[]) => out.push(a.join(' '));

for (const club of [17, 1]) test(`five seasons at club ${club}`, () => {
  const s = make(club); hireScout(s, s.scoutMarket[0].id); let promoted = 0; const best: number[] = [];
  for (let y = 0; y < 5; y++) {
    season(s, () => { for (const sc of s.scouts) if (!sc.mission) sendScout(s, sc.id, 'BRA', 'any', 12); for (const q of [...s.prospects]) if (q.potRange[1] > 72) signProspect(s, q.player.id); });
    const c = s.clubs[club], ai = Object.values(s.clubs).filter((x) => x.id !== club).map((x) => x.balance).sort((a, b) => a - b);
    expect(s.objectives.find((o) => o.kind === 'league')!.progress).toBeGreaterThan(0);
    closeSeason(s); expect(s.objectives.length).toBeGreaterThanOrEqual(3); expect(s.objectives.every((o) => o.state !== 'open')).toBe(true);
    const ac = academySquad(s).sort((a, b) => b.pot - a.pot); best.push(ac[0]?.pot ?? 0);
    log(club, s.season, 'pos', position(s), 'bal', (c.balance / 1e6).toFixed(1), 'budget', (c.transferBudget / 1e6).toFixed(1), 'wages/wk', Math.round(playerWages(s) / 1e3) + 'k of', Math.round(c.wageBudget / 1e3) + 'k', 'trust', Math.round(s.manager.boardTrust), 'fans', Math.round(s.manager.fanMood), 'acad', ac.length, ac.slice(0, 3).map((p) => `${p.ovr}/${p.pot}[${youthRange(s, p).pot}]`).join(' '), 'obj', s.objectives.map((o) => o.state[0]).join(''), 'AI bal min/med/max', [ai[0], ai[80], ai[158]].map((v) => (v / 1e6).toFixed(0)).join('/'), 'jobs', s.jobOffers.length, office(s).vacancies.length);
    expect(c.balance).toBeGreaterThan(-60e6); expect(c.balance).toBeLessThan(600e6);
    for (const p of ac) if (p.ovr > 58 && !promoteYouth(s, p.id)) promoted++;
    if (y === 1) startUpgrade(s, 'youth', 'instalments'); startNextSeason(s);
  }
  log('promoted', promoted, 'best pots', best.join(' '), 'youth lvl', s.clubs[club].facilities.youth); expect(Math.max(...best)).toBeGreaterThan(74); expect(promoted).toBeGreaterThan(0); console.info(out.splice(0).join('\n'));
}, 60000);

test('job switch mid-season, sack and staff', () => {
  const s = make(17); for (let i = 0; i < 120; i++) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); }
  expect(s.objectives.find((o) => o.kind === 'league')!.progress).toBeGreaterThan(0);
  const m = s.staffMarket[0]; expect(hireStaff(s, m.id)).toBeNull(); expect(s.clubs[17].staff.filter((x) => x.dept === m.dept).length).toBe(1); expect(requestFunds(s, 'transfer', 1).text).toBeTruthy(); expect(projectedGate(s, 33)).toBeGreaterThan(0);
  takeJob(s, 40); expect(s.clubId).toBe(40); expect(academySquad(s).every((p) => p.clubId === 40)).toBe(true); expect(s.tactics[0].xi.every((id) => s.players[id!].clubId === 40)).toBe(true); expect(clubPlayers(s, 17).length).toBeGreaterThan(20);
  expect(season(s)).toBe('season-end'); closeSeason(s); startNextSeason(s); expect(s.objectives.length).toBeGreaterThan(2);
  s.settings.sacking = true; s.manager.boardTrust = 0; expect(advanceDay(s)?.why).toBe('sacked'); const o = rescueOffers(s); expect(o.length).toBe(3); takeJob(s, o[1].clubId); expect(advanceDay(s)?.why).not.toBe('sacked'); JSON.parse(JSON.stringify(s));
}, 30000);
