import { expect, test } from 'vitest';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { advanceDay, closeSeason, finishUserMatch, leagueTable, startNextSeason, leaders } from '../src/engine/season';

test('three seasons run headless', () => {
  const s = createWorld(12345); startCareer(s, 17, { name: 'T', nat: 'ENG' }, { ...defaultSettings(), sacking: false });
  for (let y = 0; y < 3; y++) {
    let guard = 0;
    for (;;) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); if (st?.why === 'season-end') break; if (++guard > 900) throw new Error('stuck at day ' + s.day); }
    const t = leagueTable(s); expect(t.every((r) => r.p === 30)).toBe(true); for (const c of Object.values(s.comps)) if (c.kind !== 'league') expect(c.winner).not.toBeNull();
    const goals = Object.values(s.fixtures).filter((f) => f.compId === 'L1'), avg = goals.reduce((n, f) => n + f.result!.hg + f.result!.ag, 0) / goals.length;
    console.log(s.season, 'gpg', avg.toFixed(2), 'top', leaders(s, 1, 'goals', 3).map((p) => p.stats.goals), 'champion pts', leagueTable(s, 1).map((r) => r.pts).join(' '));
    closeSeason(s); startNextSeason(s);
  }
  console.log('json MB', (JSON.stringify(s).length / 1e6).toFixed(2));
}, 60000);
