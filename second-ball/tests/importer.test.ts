import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { applyRoster, autoMatch, parseCsv, previewImport, readRoster } from '../src/engine/importer';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { clubPlayers } from '../src/engine/ratings';
import { advanceDay, finishUserMatch } from '../src/engine/season';

const dir = new URL('../../players/', import.meta.url), file = (n: string) => readFileSync(new URL(n + '1.csv', dir), 'utf8');
test('csv parser handles quotes, commas and semicolons', () => {
  expect(parseCsv('a,b\r\n"x, ""y""","l1\nl2"\r\n')).toEqual([['a', 'b'], ['x, "y"', 'l1\nl2']]); expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
});
test('attributes.* schema: five leagues into a playable world', () => {
  const r = readRoster(['england', 'france', 'germany', 'italy', 'spain'].map(file)); expect(r.players).toBeGreaterThan(2500); expect(r.leagues.length).toBe(5);
  const s = createWorld(5), map = autoMatch(s, r), pre = previewImport(s, r, map); expect(pre.clashes).toEqual([]); console.log(r.warnings, r.leagues.map((l) => [l.name, l.nation, l.clubs.length]), pre.clubs, pre.players, pre.generated);
  expect(new Set(r.leagues.map((l) => l.nation)).size).toBe(5); applyRoster(s, r, map);
  for (const c of r.clubs) { const id = map[c.key]; if (id == null) continue; const sq = clubPlayers(s, id); expect(sq.length).toBeGreaterThanOrEqual(22); expect(sq.filter((p) => p.pos === 'GK').length).toBeGreaterThanOrEqual(2); expect(s.clubs[id].tactic.xi.every((x) => x != null && s.players[x])).toBe(true); expect(Math.abs(Math.max(...sq.map((p) => p.ovr)) - c.players[0].ovr)).toBeLessThanOrEqual(1); }
  startCareer(s, map[r.clubs[0].key]!, { name: 'T', nat: 'ENG' }, defaultSettings());
  for (let i = 0; i < 70; i++) { const st = advanceDay(s); if (st?.why === 'match') finishUserMatch(s, st.fixtureId); }
});
test('generic schema with sparse columns', () => {
  const rows = ['Short Name,Player Positions,Age,Overall,Potential,Club Name,League Name,Nationality,Value,Wage,Pace,Shooting'], pos = ['GK', 'RB', 'CB, CDM', 'CB', 'LB', 'CDM', 'CM', 'CAM, RM', 'RW', 'LM', 'ST', 'XX'];
  pos.forEach((p, i) => rows.push(`Sam Sample${i},"${p}",${20 + i},${60 + i},75,Test Town,Test League,${i % 2 ? 'England' : 'Atlantis'},€1.5M,€12K,80,70`));
  const r = readRoster(rows.join('\n')); expect(r.players).toBe(11); expect(r.warnings.join(' ')).toMatch(/position not recognised/); expect(r.clubs[0].players.find((p) => p.pos === 'CB')!.alt).toEqual([]); expect(r.clubs[0].players.some((p) => p.alt.includes('DM'))).toBe(true); expect(r.clubs[0].players[0].wage).toBe(12000);
  const s = createWorld(6), map = autoMatch(s, r), id = map[r.clubs[0].key]!; applyRoster(s, r, map); expect(s.clubs[id].name).toBe('Test Town'); expect(clubPlayers(s, id).length).toBeGreaterThanOrEqual(22);
  expect(() => readRoster('name,club\nA,B')).toThrow(/overall/);
});
