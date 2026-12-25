// Pieces shared by the hub and world screens.
import type { CSSProperties, ReactNode } from 'react';
import type { Club, Fixture, League, Save, TableRow } from '../../engine/types';
import { compName } from '../../engine/season';
import { fmtDay, fmtWeekday } from '../../engine/util';
import { nav, useGame } from '../../store/game';
import { clubTheme } from '../../ui/theme';
import { Crest } from '../../ui/art';
import { Form, cx } from '../../ui/kit';

/** Club colours for one part of the page (the Tailwind colour tokens resolve at :root, so they are restated here). */
export const flood = (c: Pick<Club, 'colors'>): CSSProperties => { const t = clubTheme(c.colors); return { ...t, '--color-club': t['--club'], '--color-onclub': t['--on-club'], '--color-clubink': t['--club-ink'] } as CSSProperties; };
export type Zone = 'cont' | 'up' | 'down' | null;
export const ZONE: Record<'cont' | 'up' | 'down', { c: string; t: string }> = { cont: { c: 'var(--color-sky)', t: 'Continental Shield' }, up: { c: 'var(--color-good)', t: 'Promoted' }, down: { c: 'var(--color-bad)', t: 'Relegated' } };
export const zoneOf = (l: League, pos: number): Zone => (l.tier === 1 && pos <= (l.nation === 'ENG' ? 4 : 3) ? 'cont' : l.tier === 2 && pos <= l.promoted ? 'up' : l.relegated && pos > l.clubIds.length - l.relegated ? 'down' : null);
export const outcome = (f: Fixture, clubId: number): 'W' | 'D' | 'L' | null => { const r = f.result; if (!r) return null; const h = f.home === clubId, a = h ? r.hg : r.ag, b = h ? r.ag : r.hg; if (a === b && r.pens) return (h ? r.pens[0] > r.pens[1] : r.pens[1] > r.pens[0]) ? 'W' : 'L'; return a > b ? 'W' : a < b ? 'L' : 'D'; };
export const TONE = { W: 'var(--color-good)', D: 'var(--color-mist)', L: 'var(--color-bad)' };
export const score = (f: Fixture) => (f.result ? `${f.result.hg}-${f.result.ag}` : 'v');
export const openFixture = (f: Fixture) => { const s = nav().save!; if (f.result) nav().open({ kind: 'report', fixtureId: f.id }); else if (f.day === s.day && (f.home === s.clubId || f.away === s.clubId)) nav().open({ kind: 'match', fixtureId: f.id }); else nav().open({ kind: 'club', id: f.home === s.clubId ? f.away : f.home }); };

/** One fixture on one line: home, score, away. */
export function FixtureRow({ f, date, comp, className }: { f: Fixture; date?: boolean; comp?: boolean; className?: string }) {
  const [s] = useGame(), h = s.clubs[f.home], a = s.clubs[f.away], me = s.clubId, r = f.result;
  return <button onClick={() => openFixture(f)} className={cx('w-full grid items-center gap-2 min-h-11 px-2 rounded text-left hover:bg-seat', date || comp ? 'grid-cols-[62px_minmax(0,1fr)_52px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_52px_minmax(0,1fr)]', className)}>
    {(date || comp) && <span className="text-[13px] text-mist leading-tight"><span className="block whitespace-nowrap">{date ? fmtDay(f.day) : fmtWeekday(f.day)}</span>{comp && <span className="block truncate">{f.compId === 'FR' ? 'Friendly' : s.comps[f.compId]?.short}</span>}</span>}
    <span className={cx('flex items-center gap-2 justify-end text-right', f.home === me && 'font-bold')}><span className="truncate">{h.short}</span><Crest club={h} size={22} /></span>
    <span className={cx('display text-[21px] text-center whitespace-nowrap', !r && 'text-mist')}>{score(f)}{r?.pens && <span className="block text-[13px] font-sans font-normal text-mist">{r.pens[0]}-{r.pens[1]} pens</span>}</span>
    <span className={cx('flex items-center gap-2', f.away === me && 'font-bold')}><Crest club={a} size={22} /><span className="truncate">{a.short}</span></span></button>;
}
export function LeagueTable({ rows, league, from = 1, compact, marks = true }: { rows: TableRow[]; league?: League; from?: number; compact?: boolean; marks?: boolean }) {
  const [s] = useGame();
  return <table className="data"><thead><tr><th className="n w-8" style={{ paddingLeft: 14 }}><span className="sr-only">Position</span></th><th>Club</th><th className="n">P</th>{!compact && <><th className="n max-sm:hidden">W</th><th className="n max-sm:hidden">D</th><th className="n max-sm:hidden">L</th><th className="n max-md:hidden">GF</th><th className="n max-md:hidden">GA</th></>}<th className="n">GD</th><th className="n">Pts</th>{!compact && <th className="max-md:hidden">Form</th>}</tr></thead>
    <tbody>{rows.map((r, i) => { const pos = from + i, z = league && marks ? zoneOf(league, pos) : null, c = s.clubs[r.clubId]; return <tr key={r.clubId} className="click" data-on={r.clubId === s.clubId} onClick={() => nav().open({ kind: 'club', id: r.clubId })}><td className="n text-mist" style={{ boxShadow: z ? `inset 5px 0 ${ZONE[z].c}` : undefined, paddingLeft: 14 }}>{pos}</td><td className="w-full max-w-0"><span className="flex items-center gap-2"><Crest club={c} size={22} /><button className={cx('truncate text-left', r.clubId === s.clubId && 'font-bold')}>{compact ? c.short : c.name}</button></span></td><td className="n">{r.p}</td>{!compact && <><td className="n max-sm:hidden">{r.w}</td><td className="n max-sm:hidden">{r.d}</td><td className="n max-sm:hidden">{r.l}</td><td className="n max-md:hidden">{r.gf}</td><td className="n max-md:hidden">{r.ga}</td></>}<td className="n">{r.gd > 0 ? '+' : ''}{r.gd}</td><td className="n font-bold">{r.pts}</td>{!compact && <td className="max-md:hidden"><Form form={r.form} /></td>}</tr>; })}</tbody></table>;
}
export function ZoneKey({ league }: { league: League }) { const zs = [...new Set(league.clubIds.map((_, i) => zoneOf(league, i + 1)).filter(Boolean))] as ('cont' | 'up' | 'down')[]; return <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-mist">{zs.map((z) => <li key={z} className="flex items-center gap-2"><span className="w-3 h-3 rounded-sm" style={{ background: ZONE[z].c }} />{ZONE[z].t}</li>)}</ul>; }
export function Section({ title, right, children, className }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) { return <section className={className}><header className="flex items-center justify-between gap-3 mb-2 min-h-9"><h3>{title}</h3>{right}</header>{children}</section>; }
export { compName };
export const mineOf = (s: Save, f: Fixture) => f.home === s.clubId || f.away === s.clubId;
