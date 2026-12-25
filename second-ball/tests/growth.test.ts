import { expect, test } from 'vitest';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { advanceDay, closeSeason, finishUserMatch, startNextSeason } from '../src/engine/season';
import { clubPlayers, userSquad, touchSquads } from '../src/engine/ratings';
import { makePromise, project, talkTo, talkBlocked, weeklyTraining } from '../src/engine/growth';
import { ATTRS, type Save } from '../src/engine/types';
import { ageOn } from '../src/engine/util';

const fresh = (seed: number) => { const s = createWorld(seed); startCareer(s, 17, { name: 'T', nat: 'ENG' }, { ...defaultSettings(), sacking: false }); return s; };
const season = (s: Save) => { for (let g = 0; g < 900; g++) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); if (st?.why === 'season-end') return; } throw new Error('stuck'); };
const best16 = (s: Save, id: number) => { const a = clubPlayers(s, id).map((p) => p.ovr).sort((x, y) => y - x).slice(0, 16); return a.reduce((x, y) => x + y, 0) / a.length; };
const league = (s: Save, l: number) => s.leagues[l].clubIds.reduce((t, id) => t + best16(s, id), 0) / 16;

test('ten seasons stay healthy', () => {
  const s = fresh(77), start = [1, 2, 3, 4].map((l) => league(s, l)), t0 = Date.now(), out: string[] = [];
  for (let y = 0; y < 10; y++) {
    season(s);
    const fit = Object.values(s.players).filter((p) => p.clubId != null).map((p) => p.fitness); expect(Math.min(...fit)).toBeGreaterThan(5);
    closeSeason(s); startNextSeason(s);
    const ai = Object.values(s.clubs).filter((c) => c.id !== s.clubId), sizes = ai.map((c) => clubPlayers(s, c.id).length);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(21); expect(Math.max(...sizes)).toBeLessThanOrEqual(30);
    for (const c of ai) expect(clubPlayers(s, c.id).filter((p) => p.pos === 'GK').length).toBeGreaterThanOrEqual(3);
    expect(userSquad(s).length).toBeGreaterThanOrEqual(14);
    for (const p of Object.values(s.players)) { for (const a of ATTRS) if (!Number.isFinite(p.attrs[a])) throw new Error('NaN ' + a); if (![p.ovr, p.pot, p.fitness, p.morale, p.value].every(Number.isFinite)) throw new Error('NaN player'); if (p.pot < p.ovr) throw new Error('pot'); }
    const all = Object.values(s.players), ages = all.filter((p) => p.clubId).map((p) => ageOn(p.born, s.day)); out.push([s.season, all.length, Math.min(...sizes) + '-' + Math.max(...sizes), 'user ' + userSquad(s).length, [1, 2, 3, 4].map((l) => league(s, l).toFixed(1)).join(' '), 'age ' + (ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1), 'top ' + Math.max(...all.map((p) => p.ovr)), '80+ ' + all.filter((p) => p.ovr >= 80).length].join(' | '));
    [1, 2, 3, 4].forEach((l, i) => expect(Math.abs(league(s, l) - start[i])).toBeLessThan(3.5));
  }
  process.stdout.write('start ' + start.map((x) => x.toFixed(1)).join(' ') + '\n' + out.join('\n') + `\n${Date.now() - t0}ms\n`);
}, 58000);

test('training follows the plan', () => {
  const s = fresh(5), p = userSquad(s).filter((x) => x.pos !== 'GK').sort((a, b) => b.pot - b.ovr - (a.pot - a.ovr))[0];
  p.training = { focus: 'finishing', intensity: 2, newPos: null, role: null, progress: 0 }; const f0 = p.attrs.finishing, t0 = p.attrs.tackling, est = project(s, p, p.training, 20).attrs.finishing;
  for (let i = 0; i < 20; i++) { p.injury = null; weeklyTraining(s); } expect(p.attrs.finishing).toBeGreaterThan(f0); expect(p.attrs.finishing - f0).toBeGreaterThan(p.attrs.tackling - t0); expect(Math.abs(p.attrs.finishing - est)).toBeLessThan(2);
  const q = userSquad(s).find((x) => x.pos === 'CM' && !x.alt.includes('DM'))!; q.training = { focus: 'position', intensity: 2, newPos: 'DM', role: null, progress: 0 }; for (let i = 0; i < 30; i++) { q.injury = null; weeklyTraining(s); } expect(q.alt).toContain('DM');
});
test('promises and talks have consequences', () => {
  const s = fresh(6), p = userSquad(s)[8]; expect(talkTo(s, p.id, 'minutes').good).toBe(true); expect(p.promise?.kind).toBe('playing-time'); expect(talkBlocked(s, p, 'praise')).toBeTruthy();
  const u = p.unrest; p.promise!.due = s.day + 1; advanceDay(s); expect(p.promise).toBeNull(); expect(p.unrest).toBeGreaterThan(u);
  makePromise(s, p.id, 'new-contract'); p.contract!.until += 2; advanceDay(s); expect(p.promise).toBeNull(); touchSquads();
});
