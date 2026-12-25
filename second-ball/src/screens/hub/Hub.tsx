import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { useGame, nav } from '../../store/game';
import { lastFixture, leagueTable, nextFixture } from '../../engine/season';
import { avgRating, userSquad } from '../../engine/ratings';
import { fmtDay, fmtLong, ordinal, seasonLabel } from '../../engine/util';
import { Button, Form, Panel, PlayerLink, cx, ratingTone } from '../../ui/kit';
import { Face } from '../../ui/art';
import { FixtureRow, LeagueTable, Section, TONE, outcome } from '../world/bits';
import { Cover, RestCover } from './Cover';
import { todos } from './todos';
export function Hub() {
  const [s, rev] = useGame(), me = s.clubs[s.clubId], lg = s.leagues[me.leagueId], next = nextFixture(s), last = lastFixture(s), table = useMemo(() => leagueTable(s), [rev]), pos = table.findIndex((r) => r.clubId === me.id) + 1, started = table.some((r) => r.p > 0), list = todos(s);
  const from = Math.max(1, Math.min(pos - 3, table.length - 5)), sq = userSquad(s), top = [...sq].filter((p) => p.stats.apps > 0).sort((a, b) => avgRating(b) * Math.min(1, b.stats.apps / 4) - avgRating(a) * Math.min(1, a.stats.apps / 4)).slice(0, 4), best = [...sq].sort((a, b) => b.ovr - a.ovr).slice(0, 4), news = s.news.slice(0, 12), lead = news.find((n) => n.big && s.day - n.day < 10) ?? news[0], rest = news.filter((n) => n !== lead).slice(0, 5), r = s.manager.record;
  return <div className="h-full scroll rise"><div className="p-4 md:p-6 grid gap-5 md:gap-6">
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><h2>{fmtLong(s.day)}</h2><p className="text-mist">{started ? <>{ordinal(pos)} in the {lg.name}, </> : `${lg.name}, `}{r.w + r.d + r.l ? `${r.w} won, ${r.d} drawn, ${r.l} lost as manager` : `season ${seasonLabel(s.season)}`}</p></div>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_350px]">
      {next ? <Cover s={s} f={next} /> : <RestCover s={s} title={`${ordinal(pos)} place`} text={`All your matches are played: ${table[pos - 1].pts} points in the ${lg.name}. Continue to 30 June for the review, the awards and the next campaign.`} action={<Button tone="flag" size="lg" onClick={() => void nav().play()}>Continue to the review</Button>} />}
      <Section title="Needs you today" className="flex flex-col">{list.length ? <ul className="grid content-start -mx-2">{list.slice(0, 7).map((t) => <li key={t.id}><button onClick={t.go} className="w-full flex items-center gap-3 text-left px-2 py-2.5 rounded hover:bg-stand group border-b border-line/40"><span className={cx('w-2 h-2 rounded-full flex-none', t.hot ? 'bg-flag' : 'bg-line')} /><span className="flex-1"><span className="font-semibold block truncate">{t.title}</span><span className="text-[14px] text-mist block truncate">{t.text}</span></span><ChevronRight size={18} className="text-mist group-hover:text-chalk" /></button></li>)}</ul> : <p className="text-mist">Nothing is waiting. A good day to look at <button className="underline text-chalk" onClick={() => nav().go('training')}>training</button> or <button className="underline text-chalk" onClick={() => nav().go('transfers')}>the market</button>.</p>}</Section>
    </div>
    <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)_350px]">
      <Panel title={lg.name} right={<Button size="sm" tone="ghost" onClick={() => nav().go('competitions', 'league')}>Full table</Button>} pad={false}><LeagueTable compact rows={table.slice(from - 1, from + 5)} from={from} league={lg} marks={started} /></Panel>
      <Section title="News" right={<Button size="sm" tone="ghost" onClick={() => nav().go('inbox', 'news')}>All news</Button>}>{lead ? <><button className="text-left group w-full" onClick={() => nav().go('inbox', 'news-' + lead.id)}><span className="display text-[32px] block group-hover:underline" style={{ textWrap: 'balance' }}>{lead.headline}</span><span className="text-mist block mt-2 line-clamp-2">{lead.body}</span></button><ul className="mt-3 border-t border-line/60">{rest.map((n) => <li key={n.id}><button onClick={() => nav().go('inbox', 'news-' + n.id)} className="w-full flex gap-3 items-baseline text-left py-2 border-b border-line/40 hover:underline"><span className="text-[14px] text-mist w-12 flex-none">{fmtDay(n.day)}</span><span className="truncate">{n.headline}</span></button></li>)}</ul></> : <p className="text-mist">No headlines yet. The papers wake up when the season starts.</p>}</Section>
      <div className="grid gap-6 content-start lg:col-span-2 xl:col-span-1 lg:grid-cols-2 xl:grid-cols-1">
        <Section title="Last match" right={me.form.length ? <Form form={me.form} /> : undefined}>{last ? <div className="bg-stand rounded-lg p-1.5" style={{ boxShadow: `inset 5px 0 ${TONE[outcome(last, me.id)!]}` }}><FixtureRow f={last} /></div> : <p className="text-mist">You have not played yet. Friendlies come first.</p>}</Section>
        <Section title={top.length ? 'In form' : 'Your best players'}><ul className="grid gap-1.5">{(top.length ? top : best).map((p) => <li key={p.id} className="flex items-center gap-2.5"><Face player={p} size={36} /><PlayerLink p={p} className="flex-1" />{top.length ? <><span className="text-[14px] text-mist">{p.stats.goals > 0 ? `${p.stats.goals} ${p.stats.goals === 1 ? 'goal' : 'goals'}` : `${p.stats.apps} apps`}</span><span className="display text-[22px]" style={{ color: ratingTone(avgRating(p)) }}>{avgRating(p).toFixed(1)}</span></> : <span className="display text-[22px]">{p.ovr}</span>}</li>)}</ul></Section>
      </div></div></div></div>;
}
