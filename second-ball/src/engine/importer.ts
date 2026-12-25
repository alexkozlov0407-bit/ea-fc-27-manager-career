// Roster importer: turns a player CSV the user owns into squads in a brand-new world. Nothing from any file ships with the game.
import type { Attr, Attrs, Club, Player, Pos, Save } from './types';
import { TRAITS, WEIGHTS, calcValue, clubPlayers, fairWage, ratingAt, refreshOvr, touchSquads } from './ratings';
import { NATIONS, genPlayer, randomNat, roleFor } from './world';
import { autoPick } from './tactics';
import { ageOn, avg, clamp, dayOf, int, nice } from './util';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false; const t = text.replace(/^\uFEFF/, '');
  const head = t.slice(0, t.search(/\r?\n|$/)), sep = [',', ';', '\t'].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export interface RosterPlayer { first: string; last: string; pos: Pos; alt: Pos[]; age: number; born: { m: number; d: number; y: number } | null; ovr: number; pot: number | null; club: string; league: string; nat: string | null; foot: 'L' | 'R' | 'B' | null; height: number | null; wage: number | null; until: number | null; clause: number | null; no: number | null; attrs: Partial<Attrs> }
export interface RosterClub { key: string; name: string; league: string; players: RosterPlayer[]; ovr: number }
export interface Roster { players: number; clubs: RosterClub[]; leagues: { name: string; clubs: string[]; ovr: number; nation: string | null }[]; found: string[]; missing: string[]; warnings: string[] }

const norm = (h: string) => h.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^(attributes|info|stats)\./, '').replace(/[^a-z0-9]/g, '');
const F: Record<string, string[]> = {
  first: ['namefirstname', 'firstname', 'givenname'], last: ['namelastname', 'lastname', 'surname', 'familyname'], known: ['nameknownas', 'knownas', 'commonname', 'shortname', 'displayname'], full: ['name', 'playername', 'fullname', 'longname', 'player'],
  pos: ['primaryposition', 'position', 'positions', 'playerpositions', 'pos', 'bestposition', 'preferredposition'], alt: ['otherpositions', 'alternativepositions', 'altpositions', 'alternatepositions', 'secondarypositions'],
  age: ['age'], born: ['birthdate', 'dob', 'dateofbirth', 'birthday'], ovr: ['overallrating', 'overall', 'ovr', 'rating', 'ova'], pot: ['potential', 'pot', 'potentialrating'],
  club: ['teamsclubteamname', 'club', 'clubname', 'team', 'teamname', 'currentclub'], league: ['league', 'leaguename', 'teamsclubteamleagueid', 'leagueid', 'competition', 'division'],
  nat: ['nationname', 'nationality', 'nationalityname', 'nation', 'country', 'countryname'], foot: ['preferredfoot', 'foot', 'strongfoot'], height: ['height', 'heightcm'],
  wage: ['wageeur', 'wage', 'weeklywage', 'salary', 'wages'], until: ['contractenddate', 'contractuntil', 'clubcontractvaliduntil', 'clubcontractvaliduntilyear', 'contractexpiry', 'contractexpires', 'contractend'], clause: ['releaseclause', 'releaseclauseeur'], no: ['teamsclubteamjerseynumber', 'jerseynumber', 'shirtnumber', 'clubjerseynumber', 'squadnumber'], gender: ['gender', 'sex'],
};
// our attribute <- weighted source columns (any that exist are used)
const A: Record<Attr, [string[], number][]> = {
  pace: [[['acceleration', 'movementacceleration'], 1], [['sprintspeed', 'movementsprintspeed'], 1], [['pace', 'pac', 'cardattrspac'], 0.01]], stamina: [[['stamina', 'powerstamina'], 1], [['physical', 'physicality', 'physic', 'phy'], 0.01]],
  strength: [[['strength', 'powerstrength'], 1], [['physical', 'physicality', 'physic', 'phy', 'cardattrsphy'], 0.01]], agility: [[['agility', 'movementagility'], 3], [['balance', 'movementbalance'], 1], [['dribbling', 'dri'], 0.01]], jumping: [[['jumping', 'powerjumping'], 1], [['physical', 'physicality', 'physic', 'phy'], 0.01]],
  finishing: [[['finishing', 'attackingfinishing'], 4], [['volleys', 'attackingvolleys'], 1], [['shooting', 'sho', 'cardattrssho'], 0.01]], longShots: [[['longshots', 'powerlongshots'], 3], [['shotpower', 'powershotpower'], 1], [['shooting', 'sho'], 0.01]],
  shortPass: [[['shortpassing', 'attackingshortpassing', 'shortpass'], 1], [['passing', 'pas', 'cardattrspas'], 0.01]], longPass: [[['longpassing', 'skilllongpassing', 'longpass'], 1], [['passing', 'pas'], 0.01]], crossing: [[['crossing', 'attackingcrossing'], 1], [['passing', 'pas'], 0.01]],
  vision: [[['vision', 'mentalityvision'], 1], [['passing', 'pas'], 0.01]], dribbling: [[['dribbling', 'skilldribbling', 'dri', 'cardattrsdri'], 1]], firstTouch: [[['ballcontrol', 'skillballcontrol', 'firsttouch'], 1], [['dribbling', 'dri'], 0.01]],
  tackling: [[['standingtackle', 'defendingstandingtackle', 'tackling'], 2], [['slidingtackle', 'defendingslidingtackle'], 1], [['defending', 'def', 'cardattrsdef'], 0.01]], marking: [[['marking', 'defensiveawareness', 'defendingmarking', 'defendingmarkingawareness'], 1], [['defending', 'def'], 0.01]],
  heading: [[['headingaccuracy', 'attackingheadingaccuracy', 'heading'], 1]], positioning: [[['interceptions', 'mentalityinterceptions'], 1], [['defending', 'def'], 0.01]], composure: [[['composure', 'mentalitycomposure'], 2], [['reactions', 'movementreactions'], 1]], workRate: [[['stamina', 'powerstamina'], 1], [['aggression', 'mentalityaggression'], 1]],
  setPieces: [[['freekickaccuracy', 'skillfkaccuracy', 'fkaccuracy'], 2], [['curve', 'skillcurve'], 1], [['penalties', 'mentalitypenalties'], 1]],
  reflexes: [[['gkreflexes', 'goalkeepingreflexes', 'goalkeepingreflexes', 'reflexes'], 3], [['gkdiving', 'goalkeepingdiving', 'diving'], 2]], handling: [[['gkhandling', 'goalkeepinghandling', 'handling'], 1]], command: [[['gkpositioning', 'goalkeepingpositioning'], 1]], kicking: [[['gkkicking', 'goalkeepingkicking', 'kicking'], 1]],
};
const P: Record<string, Pos> = { GK: 'GK', G: 'GK', CB: 'CB', LCB: 'CB', RCB: 'CB', SW: 'CB', DC: 'CB', RB: 'RB', RWB: 'RB', DR: 'RB', WBR: 'RB', LB: 'LB', LWB: 'LB', DL: 'LB', WBL: 'LB', CDM: 'DM', DM: 'DM', LDM: 'DM', RDM: 'DM', CM: 'CM', LCM: 'CM', RCM: 'CM', MC: 'CM', CAM: 'AM', AM: 'AM', LAM: 'AM', RAM: 'AM', AMC: 'AM', RM: 'RW', RW: 'RW', RF: 'RW', MR: 'RW', AMR: 'RW', LM: 'LW', LW: 'LW', LF: 'LW', ML: 'LW', AML: 'LW', ST: 'ST', CF: 'ST', LS: 'ST', RS: 'ST', FW: 'ST', SC: 'ST', STRIKER: 'ST', GOALKEEPER: 'GK', DEFENDER: 'CB', MIDFIELDER: 'CM', FORWARD: 'ST', ATTACKER: 'ST', DEF: 'CB', MID: 'CM', FWD: 'ST', ATT: 'ST', D: 'CB', M: 'CM', F: 'ST' };
const positions = (t: string): Pos[] => [...new Set(t.toUpperCase().split(/[^A-Z]+/).map((x) => P[x]).filter(Boolean))];
const NAT_ALIAS: Record<string, string> = { england: 'ENG', spain: 'ESP', germany: 'GER', italy: 'ITA', france: 'FRA', portugal: 'POR', netherlands: 'NED', holland: 'NED', brazil: 'BRA', argentina: 'ARG', belgium: 'BEL', nigeria: 'NGA', senegal: 'SEN', croatia: 'CRO', denmark: 'DEN', japan: 'JPN', unitedstates: 'USA', usa: 'USA', unitedstatesofamerica: 'USA' };
const natCode = (t: string) => NAT_ALIAS[norm(t)] ?? NATIONS.find((n) => n.code === t.trim().toUpperCase())?.code ?? null;
/** Plain numbers, "€1.2M", "63+2", "185cm", "6'1"" all become numbers. */
function num(t: string | undefined): number | null {
  if (!t) return null; const ft = t.match(/^(\d)'\s*(\d+)/); if (ft) return Math.round(+ft[1] * 30.48 + +ft[2] * 2.54);
  const m = t.replace(/[€£$,\s]/g, '').match(/^(-?\d+(?:\.\d+)?)([kmb])?/i); return m ? +m[1] * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? '').toLowerCase()] ?? 1) : null;
}

/** Read a CSV into clubs and players. Throws an Error with a plain message when the file cannot be used. */
export function readRoster(texts: string | string[]): Roster {
  const all: RosterPlayer[] = [], warnings: string[] = [], found = new Set<string>(); let noPos = 0, noOvr = 0, women = 0, noNat = 0, dupes = 0; const seen = new Set<string>(), missing = new Set<string>();
  for (const text of Array.isArray(texts) ? texts : [texts]) {
    const rows = parseCsv(text); if (rows.length < 2) throw new Error('This file has no player rows.');
    const heads = rows[0].map(norm), col = (names: string[]) => { for (const n of names) { const i = heads.indexOf(n); if (i >= 0) return i; } return -1; };
    const c: Record<string, number> = {}; for (const k in F) { c[k] = col(F[k]); if (c[k] >= 0) found.add(k); }
    if (c.ovr < 0) throw new Error('No overall rating column found. Name one "overall" or "overall_rating".');
    if (c.club < 0) throw new Error('No club column found. Name one "club".');
    if (c.pos < 0) throw new Error('No position column found. Name one "position".');
    if (c.full < 0 && c.last < 0 && c.known < 0) throw new Error('No name column found. Name one "name".');
    const ac = Object.entries(A).map(([k, src]) => { const has = src.map(([n, w]) => [col(n), w] as const).filter(([i]) => i >= 0); if (!has.length) missing.add(k); return [k as Attr, has] as const; });
    for (const r of rows.slice(1)) {
      const g = (k: string) => (c[k] >= 0 ? (r[c[k]] ?? '').trim() : ''), ovr = num(g('ovr')); if (!ovr || ovr < 1 || ovr > 99) { noOvr++; continue; }
      if (/^(f|female|women?|w)$/i.test(g('gender'))) women++;
      let ps = positions(g('pos')); if (!ps.length) { noPos++; continue; }
      const alt = [...new Set([...ps.slice(1), ...positions(g('alt'))])].filter((x) => x !== ps[0]).slice(0, 3);
      let first = g('first'), last = g('last'); const known = g('known') || g('full');
      if (known && (!last || (g('known') && known.split(' ').length <= 3))) { const w = known.split(/\s+/); if (w.length > 1) { first = w[0]; last = w.slice(1).join(' '); } else { first = first && first !== known && last ? first.split(' ')[0] : known; last = known; } }
      if (!first && !last) continue; first ||= last; last ||= first;
      const club = g('club') || 'Free agents', key = `${first}|${last}|${club}|${ovr}|${g('born') || g('age')}`; if (seen.has(key)) { dupes++; continue; } seen.add(key);
      const bd = g('born').match(/^(\d{4})-(\d\d)-(\d\d)/), nat = natCode(g('nat')); if (g('nat') && !nat) noNat++;
      const attrs: Partial<Attrs> = {}; for (const [k, src] of ac) { let t = 0, w = 0; for (const [i, wt] of src) { const v = num(r[i]); if (v != null && v > 0) { t += v * wt; w += wt; } } if (w) attrs[k] = clamp(t / w, 1, 99); }
      const uy = g('until').match(/(20\d\d)/), ft = g('foot').toLowerCase(), wg = num(g('wage'));
      all.push({ first, last, pos: ps[0], alt, age: num(g('age')) ?? 0, born: bd ? { y: +bd[1], m: +bd[2], d: +bd[3] } : null, ovr: Math.round(ovr), pot: num(g('pot')), club, league: g('league') || 'Unnamed league', nat, foot: ft.startsWith('l') ? 'L' : ft.startsWith('r') ? 'R' : ft ? 'B' : null, height: num(g('height')), wage: wg && wg > 100 ? wg : null, until: uy ? +uy[1] : null, clause: num(g('clause')), no: num(g('no')), attrs });
    }
  }
  if (!all.length) throw new Error('No usable players in this file: every row was missing a rating or a position.');
  const m = new Map<string, RosterClub>(); for (const p of all) { const k = p.league + '|' + p.club, x = m.get(k) ?? { key: k, name: p.club, league: p.league, players: [], ovr: 0 }; x.players.push(p); m.set(k, x); }
  const clubs = [...m.values()]; for (const x of clubs) { x.players.sort((a, b) => b.ovr - a.ovr); x.ovr = avg(x.players.slice(0, 14).map((p) => p.ovr)); } clubs.sort((a, b) => b.ovr - a.ovr);
  const leagues = [...new Set(clubs.map((x) => x.league))].map((name) => { const cs = clubs.filter((x) => x.league === name), tally: Record<string, number> = {}; cs.forEach((x) => x.players.forEach((p) => { if (p.nat) tally[p.nat] = (tally[p.nat] ?? 0) + 1; })); return { name, clubs: cs.map((x) => x.key), ovr: avg(cs.map((x) => x.ovr)), nation: Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }; }).sort((a, b) => b.ovr - a.ovr);
  const n = (k: number, one: string, many: string) => k && warnings.push(`${k} ${k === 1 ? one : many}`);
  n(noOvr, 'row skipped: no overall rating', 'rows skipped: no overall rating'); n(noPos, 'row skipped: position not recognised', 'rows skipped: position not recognised'); n(dupes, 'duplicate player ignored', 'duplicate players ignored');
  n(noNat, "player's country is not in the game and becomes the club's country", "players' countries are not in the game and become the club's country"); if (women) warnings.push(`${women} rows are marked as women's players. They import like any other row.`);
  if (missing.size >= 20) warnings.push('No detailed attributes in this file. They are generated to match each overall rating.'); else if (missing.size) warnings.push(`${missing.size} attributes are not in this file and are generated.`);
  const thin = clubs.filter((x) => x.players.length < 11).length; n(thin, 'club has fewer than 11 players and is left out unless you match it', 'clubs have fewer than 11 players and are left out unless you match them');
  return { players: all.length, clubs, leagues, found: [...found], missing: [...missing], warnings };
}

/** Suggest a world club for every imported club: leagues pair by country then strength, clubs pair by rank. */
export function autoMatch(s: Save, r: Roster): Record<string, number | null> {
  const map: Record<string, number | null> = {}, ranked = (nat: string) => { const ls = Object.values(s.leagues).filter((l) => l.nation === nat).sort((a, b) => a.tier - b.tier); return ls.flatMap((l) => l.clubIds.filter((id) => s.clubs[id].name !== 'Veylo FC').sort((a, b) => s.clubs[b].rep - s.clubs[a].rep)); };
  const nations = [...new Set(Object.values(s.leagues).map((l) => l.nation))], pools = new Map(nations.map((n) => [n, ranked(n)])), used = new Set<string>();
  const take = (lg: Roster['leagues'][number], nat: string) => { const pool = pools.get(nat)!; for (const k of lg.clubs) { const c = r.clubs.find((x) => x.key === k)!; map[k] = c.players.length < 11 || c.name === 'Free agents' ? null : pool.shift() ?? null; } used.add(nat); };
  const rest: Roster['leagues'] = [];
  for (const l of r.leagues) if (l.nation && pools.has(l.nation) && !used.has(l.nation) && l.clubs.length > 3) take(l, l.nation); else rest.push(l);
  for (const l of rest) { const open = nations.filter((n) => !used.has(n)), nat = (l.nation && pools.has(l.nation) && pools.get(l.nation)!.length ? l.nation : null) ?? open[0] ?? nations.reduce((a, b) => (pools.get(b)!.length > pools.get(a)!.length ? b : a)); take(l, nat); }
  return map;
}

const NEED: [Pos[], number][] = [[['GK'], 2], [['RB'], 2], [['LB'], 2], [['CB'], 4], [['DM', 'CM'], 5], [['AM', 'CM'], 1], [['RW', 'AM'], 2], [['LW', 'AM'], 2], [['ST'], 2]];
/** Positions a squad still needs before it can play a season. */
export function shortfall(ps: { pos: Pos; alt: Pos[] }[]): Pos[] {
  const out: Pos[] = []; for (const [pos, n] of NEED) { const have = ps.filter((p) => pos.includes(p.pos) || p.alt.some((a) => a === pos[0])).length; for (let i = have; i < n; i++) out.push(pos[0]); }
  const cyc: Pos[] = ['CM', 'CB', 'ST', 'RW', 'LW']; for (let i = 0; ps.length + out.length < 22; i++) out.push(cyc[i % 5]); return out;
}
export const MAX_SQUAD = 32;
export interface ImportPreview { clubs: number; players: number; generated: number; dropped: number; left: string[]; clashes: string[] }
export function previewImport(s: Save, r: Roster, map: Record<string, number | null>): ImportPreview {
  const o: ImportPreview = { clubs: 0, players: 0, generated: 0, dropped: 0, left: [], clashes: [] }, seen = new Map<number, string>();
  for (const c of r.clubs) { const id = map[c.key]; if (id == null) { o.left.push(c.name); continue; } if (seen.has(id)) o.clashes.push(`${c.name} and ${seen.get(id)} both replace ${s.clubs[id].name}`); seen.set(id, c.name); const keep = c.players.slice(0, MAX_SQUAD); o.clubs++; o.players += keep.length; o.dropped += c.players.length - keep.length; o.generated += shortfall(keep).length; }
  return o;
}

const shortOf = (n: string) => { const w = n.replace(/\b(FC|CF|AC|AFC|SC|AS|SV|VfB|VfL|TSG|RC|CD|UD|SSC|SS|US|OGC|RCD|1\.|\d{4}|0\d)\b/g, '').replace(/&.*/, '').replace(/\s+/g, ' ').trim() || n; return w.length <= 15 ? w : w.split(' ').slice(0, 2).join(' ').slice(0, 16).trim(); };
/** Put the imported squads into a world that has not started yet. */
export function applyRoster(s: Save, r: Roster, map: Record<string, number | null>, opts: { rename: boolean } = { rename: true }): ImportPreview {
  if (s.clubId) throw new Error('A roster can only be loaded into a new career.');
  const pre = previewImport(s, r, map); if (pre.clashes.length) throw new Error(pre.clashes[0]);
  for (const rc of r.clubs) {
    const cid = map[rc.key]; if (cid == null) continue; const c: Club = s.clubs[cid];
    for (const p of clubPlayers(s, cid)) delete s.players[p.id];
    const keep = rc.players.slice(0, MAX_SQUAD), squad: Player[] = keep.map((x) => toPlayer(s, x, c)), low = Math.min(...keep.slice(0, 18).map((p) => p.ovr)) - 3;
    for (const pos of shortfall(keep)) squad.push(genPlayer(s, s.day, { pos, ovr: clamp(low - int(s, 0, 4), 38, 80), age: int(s, 18, 23), nat: randomNat(s, c.nation, 0.8) }));
    if (opts.rename) { c.name = rc.name; c.short = shortOf(rc.name); c.code = (c.short.normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3) || 'CLB').toUpperCase(); }
    c.rep = clamp(Math.round((rc.ovr - 41.5) / 0.42), 20, 97); c.capacity = Math.max(c.capacity, Math.round((6000 + Math.pow(c.rep / 100, 2.6) * 72000) / 100) * 100); c.ticket = Math.round(12 + c.rep * 0.42); c.balance = nice(Math.pow(c.rep / 100, 5) * 260e6 + 1.5e6); c.transferBudget = nice(Math.pow(c.rep / 100, 5.2) * 150e6 + 4e5);
    const rank = [...squad].sort((a, b) => b.ovr - a.ovr), nums = new Set<number>();
    squad.forEach((p, i) => {
      const src = keep[i], age = ageOn(p.born, s.day), fair = fairWage(p.ovr, age, c.rep); p.clubId = cid;
      let no = src?.no ?? 0; if (!no || no > 99 || nums.has(no)) { no = 2; while (nums.has(no)) no++; } nums.add(no); p.squadNo = no;
      p.contract = { wage: nice(src?.wage ? clamp(src.wage, fair * 0.35, fair * 2.6) : fair), until: src?.until ? clamp(src.until, s.season + 1, s.season + 6) : s.season + int(s, 1, 4), role: roleFor(rank.indexOf(p), age), releaseClause: src?.clause && src.clause > 1e5 ? nice(src.clause) : null, signingBonus: 0, goalBonus: 0 };
      p.value = calcValue(p, s.day, s.season); s.players[p.id] = p;
    });
    c.wageBudget = nice(squad.reduce((t, p) => t + p.contract!.wage, 0) * 1.12);
  }
  touchSquads(); for (const rc of r.clubs) { const id = map[rc.key]; if (id != null) autoPick(s, s.clubs[id].tactic, clubPlayers(s, id)); }
  return pre;
}
function toPlayer(s: Save, x: RosterPlayer, c: Club): Player {
  const { y, m, d } = x.born ?? { y: 0, m: 0, d: 0 }, age = clamp(x.born ? ageOn(dayOf(y, m, d), s.day) : x.age || 25, 15, 44);
  const p = genPlayer(s, s.day, { pos: x.pos, ovr: x.ovr, age, nat: x.nat ?? c.nation }); p.first = x.first; p.last = x.last; if (x.born) p.born = dayOf(y, m, d);
  if (x.foot) p.foot = x.foot; if (x.height && x.height > 140 && x.height < 220) p.height = Math.round(x.height); p.alt = x.alt;
  for (const k in x.attrs) p.attrs[k as Attr] = x.attrs[k as Attr]!;
  if (x.pos === 'GK') { if (x.attrs.command != null) p.attrs.positioning = x.attrs.command; if (x.attrs.composure == null || x.attrs.composure < x.ovr - 15) p.attrs.composure = x.ovr - 4; }
  // our weighting differs from the file's, so nudge the key attributes until the rating matches exactly
  for (let i = 0; i < 12; i++) { const diff = x.ovr - ratingAt(p.attrs, x.pos); if (Math.abs(diff) < 0.05) break; for (const k in WEIGHTS[x.pos]) p.attrs[k as Attr] = clamp(p.attrs[k as Attr] + diff, 3, 99); }
  p.traits = TRAITS.filter((t) => t.pos.includes(x.pos) && p.attrs[t.key] >= Math.max(68, x.ovr + 2)).sort((a, b) => p.attrs[b.key] - p.attrs[a.key]).slice(0, x.ovr >= 84 ? 4 : x.ovr >= 78 ? 3 : x.ovr >= 71 ? 2 : 1).map((t) => t.id);
  refreshOvr(p); p.pot = p.basePot = Math.round(clamp(x.pot ?? p.pot, p.ovr, 97)); p.seasonStartOvr = p.ovr; return p;
}
