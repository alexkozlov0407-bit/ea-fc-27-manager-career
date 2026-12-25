import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react';
import type { Fixture, Save } from '../../engine/types';
import { nav, useGame } from '../../store/game';
import { SEASON_END, clubFixtures, compName, fixturesOn } from '../../engine/season';
import { SEASON_START, windows } from '../../engine/world';
import { dayOf, fmtDay, fmtLong, fmtMonth, seasonLabel, weekday, ymd } from '../../engine/util';
import { Button, Page, Tabs, cx } from '../../ui/kit';
import { Crest } from '../../ui/art';
import { FixtureRow, Section, TONE, mineOf, openFixture, outcome, score } from './bits';
/** Dates worth a note: windows, cup rounds, season end, weekends without league football. */
function notes(s: Save): Map<number, string[]> {
  const m = new Map<number, string[]>(), add = (d: number, t: string) => m.set(d, [...(m.get(d) ?? []), t]);
  for (const [a, b] of windows(s.season)) { add(a, 'Transfer window opens'); add(b, 'Transfer deadline'); }
  for (const c of [s.comps['CUP-' + s.clubs[s.clubId].nation], s.comps.CONT]) if (c) for (const r of c.rounds) add(r.day, `${c.name}: ${r.name.toLowerCase()}`);
  const lg = Object.values(s.fixtures).filter((f) => f.compId === 'L' + s.clubs[s.clubId].leagueId).map((f) => f.day), a = Math.min(...lg), b = Math.max(...lg), has = new Set(lg); for (let d = a; d < b; d += 7) if (!has.has(d)) { const { m: mo } = ymd(d); add(d, mo === 12 || mo === 1 ? 'Winter break' : 'International break'); }
  add(SEASON_END(s.season), 'Season review'); return m;
}
export function Calendar() {
  const [s] = useGame(), [sel, setSel] = useState(s.day), [cur, setCur] = useState(() => ymd(s.day)), [view, setView] = useState<'month' | 'season'>('month'), info = useMemo(() => notes(s), [s.season, s.clubId]);
  const first = dayOf(cur.y, cur.m, 1), start = first - ((weekday(first) + 6) % 7), move = (d: number) => { const x = ymd(dayOf(cur.y, cur.m, 15) + d * 30); setCur(x); }, win = (d: number) => windows(s.season).some(([a, b]) => d >= a && d <= b), lo = ymd(SEASON_START(s.season)), hi = ymd(SEASON_END(s.season)), key = cur.y * 12 + cur.m;
  const mine = (d: number) => fixturesOn(s, d).find((f) => mineOf(s, f)), pick = (d: number) => { setSel(d); const x = ymd(d); if (x.m !== cur.m) setCur(x); };
  return <Page title="Calendar" sub={`Season ${seasonLabel(s.season)}`} tabs={<Tabs value={view} onChange={setView} items={[{ id: 'month', label: 'Month' }, { id: 'season', label: 'Whole season' }]} />}>
    {view === 'season' ? <Season s={s} info={info} /> : <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6">
      <div><div className="flex items-center gap-2 mb-3"><Button aria-label="Previous month" disabled={key <= lo.y * 12 + lo.m} onClick={() => move(-1)}><ChevronLeft size={20} /></Button><h2 className="flex-1 text-center">{fmtMonth(first)}</h2><Button aria-label="Next month" disabled={key >= hi.y * 12 + hi.m} onClick={() => move(1)}><ChevronRight size={20} /></Button><Button tone="ghost" onClick={() => { setCur(ymd(s.day)); setSel(s.day); }}>Today</Button></div>
        <div className="grid grid-cols-7 text-[14px] text-mist mb-1">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="px-2">{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">{Array.from({ length: 42 }, (_, i) => start + i).filter((d, i, all) => i < 35 || ymd(all[35]).m === cur.m).map((d) => {
          const f = mine(d), o = f && s.clubs[f.home === s.clubId ? f.away : f.home], out = ymd(d).m !== cur.m, w = f && outcome(f, s.clubId), n = info.get(d);
          return <button key={d} aria-label={`${fmtLong(d)}${o ? `, ${o.name}` : ''}`} aria-pressed={d === sel} onClick={() => pick(d)} className={cx('relative h-[74px] sm:h-[92px] rounded text-left p-1.5 sm:p-2 overflow-hidden', d === sel ? 'ring-2 ring-chalk' : '', f ? 'bg-seat' : 'bg-stand', out && 'opacity-35', d < s.day && !f && 'opacity-60')} style={w ? { boxShadow: `inset 0 -5px ${TONE[w]}` } : undefined}>
            <span className={cx('font-semibold text-[15px]', d === s.day && 'bg-flag text-ink rounded-sm px-1.5')}>{ymd(d).d}</span>{win(d) && <span title="Transfer window open" className="absolute left-0 top-0 h-1 w-full bg-sky opacity-70" />}
            {o ? <><Crest club={o} size={40} className="absolute right-1 sm:right-2 bottom-2.5 sm:bottom-auto sm:top-4 max-sm:!w-7 max-sm:!h-7" /><span className="absolute left-2 bottom-2.5 text-[13px] max-sm:hidden leading-tight"><span className="block font-semibold">{f.result ? score(f) : f.neutral ? 'Neutral' : f.home === s.clubId ? 'Home' : 'Away'}</span></span></> : n ? <span className="absolute left-2 right-1 bottom-1.5 text-[13px] text-mist leading-tight max-sm:hidden line-clamp-2">{n[0]}</span> : weekday(d) === 1 && !out ? <Dumbbell size={15} aria-label="Training" className="absolute left-2 bottom-2.5 text-fog" /> : null}{n && <span className="sm:hidden absolute left-2 bottom-2 w-1.5 h-1.5 rounded-full bg-chalk" />}</button>; })}</div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-[14px] text-mist"><li className="flex items-center gap-2"><span className="w-4 h-1 bg-sky" />Transfer window</li><li className="flex items-center gap-2"><Dumbbell size={15} />Weekly training</li></ul></div>
      <DayPanel d={sel} notes={info.get(sel) ?? []} /></div>}</Page>;
}
function DayPanel({ d, notes }: { d: number; notes: string[] }) {
  const [s] = useGame(), fx = fixturesOn(s, d), mine = fx.find((f) => mineOf(s, f)), nat = s.clubs[s.clubId].nation, rest = fx.filter((f) => f !== mine), near = rest.filter((f) => f.compId === 'L' + s.clubs[s.clubId].leagueId || f.compId === 'CONT' || f.compId === 'CUP-' + nat), show = near.length ? near : rest, [all, setAll] = useState(false), before = clubFixtures(s, s.clubId).filter((f) => !f.result && f.day >= s.day && f.day < d).length;
  return <aside><h2>{fmtLong(d)}</h2>{d > s.day ? <div className="mt-3"><Button tone="flag" className="w-full" onClick={() => void nav().play(d)}>Simulate to this day</Button><p className="text-[14px] text-mist mt-2">{before ? `You have ${before} ${before === 1 ? 'match' : 'matches'} before then. ` : ''}Play stops for matches and for mail that needs an answer.</p></div> : d === s.day ? <p className="text-mist mt-1">Today</p> : null}
    {notes.length > 0 && <ul className="mt-4 grid gap-1">{notes.map((n) => <li key={n} className="font-semibold">{n}</li>)}</ul>}{weekday(d) === 1 && <p className="mt-3 text-mist">Training report and wages day.</p>}
    {mine && <div className="mt-4 bg-club text-onclub rounded-lg p-4"><p>{compName(s, mine)}{mine.compId !== 'FR' && `, ${mine.label.toLowerCase()}`}</p><div className="flex items-center justify-around my-4">{[mine.home, mine.away].map((id, i) => <div key={id} className={cx('grid justify-items-center gap-2 w-[110px]', i > 0 && 'order-3')}><Crest club={s.clubs[id]} size={66} /><b className="text-center leading-tight">{s.clubs[id].short}</b></div>)}<span className="display text-[40px] order-2">{score(mine)}</span></div><p className="text-center">{mine.neutral ? 'Neutral ground' : s.clubs[mine.home].stadium}</p><button className="w-full min-h-11 mt-3 rounded bg-turf text-chalk font-semibold" onClick={() => openFixture(mine)}>{mine.result ? 'Match report' : d === s.day ? 'Go to the match' : 'Look at the opponent'}</button></div>}
    {show.length > 0 && <Section className="mt-5" title={near.length ? 'Also that day' : 'Elsewhere'}>{show.slice(0, all ? 99 : 8).map((f) => <FixtureRow key={f.id} f={f} />)}{show.length > 8 && !all && <Button size="sm" tone="ghost" onClick={() => setAll(true)}>Show {show.length - 8} more</Button>}</Section>}{!fx.length && !notes.length && <p className="text-mist mt-4">No matches.</p>}</aside>;
}
function Season({ s, info }: { s: Save; info: Map<number, string[]> }) {
  const fx = clubFixtures(s, s.clubId), months = Array.from({ length: 12 }, (_, i) => { const m = ((i + 6) % 12) + 1; return dayOf(s.season + (m < 7 ? 1 : 0), m, 1); });
  return <div className="columns-1 md:columns-2 2xl:columns-3 gap-9">{months.map((d) => { const { y, m } = ymd(d), end = dayOf(m === 12 ? y + 1 : y, (m % 12) + 1, 1), rows: { d: number; f?: Fixture; t?: string }[] = [...fx.filter((f) => f.day >= d && f.day < end).map((f) => ({ d: f.day, f })), ...[...info].filter(([k]) => k >= d && k < end).flatMap(([k, ts]) => ts.map((t) => ({ d: k, t })))].sort((a, b) => a.d - b.d); return rows.length ? <section key={d} className="break-inside-avoid mb-7"><h3 className="border-b border-line pb-1.5 mb-1">{fmtMonth(d)}</h3>{rows.map((r, i) => r.f ? <div key={i} style={r.f.result ? { boxShadow: `inset 4px 0 ${TONE[outcome(r.f, s.clubId)!]}` } : undefined}><FixtureRow f={r.f} date comp /></div> : <p key={i} className="grid grid-cols-[62px_1fr] gap-2 px-2 py-1.5 text-mist text-[15px]"><span className="text-[13px]">{fmtDay(r.d)}</span>{r.t}</p>)}</section> : null; })}</div>;
}
