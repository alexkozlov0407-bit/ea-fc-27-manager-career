import { useMemo } from 'react';
import { act, nav, useGame } from '../../store/game';
import { Button, Modal } from '../../ui/kit';
import { Crest } from '../../ui/art';
import { leagueTable } from '../../engine/season';
import { office } from '../../engine/finance';
import { rescueOffers, takeJob } from '../../engine/board';
import { money, ordinal } from '../../engine/util';
const low = (x: string) => x[0].toLowerCase() + x.slice(1);
export function Sacked() {
  const [s] = useGame(), c = s.clubs[s.clubId], offers = useMemo(() => rescueOffers(s), [s.clubId]), t = leagueTable(s), i = t.findIndex((r) => r.clubId === c.id), r = t[i], bad = [...office(s).trust].filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 3), good = [...office(s).trust].filter((x) => x.delta > 0 && x.reason.startsWith('Beat')).sort((a, b) => b.delta - a.delta)[0];
  return <Modal size="full"><div className="min-h-full grid content-center max-w-[1040px] mx-auto gap-7 py-4"><header className="flex flex-wrap items-center gap-5"><Crest club={c} size={84} /><div className="flex-1 basis-[280px]"><h1>{c.name} have let you go</h1><p className="text-mist mt-2 max-w-[60ch]">You leave them {ordinal(i + 1)} after {r.p} league games: {r.w} won, {r.d} drawn, {r.l} lost.{good ? ` The best day: you ${low(good.reason)}.` : ''}</p></div></header>
    {bad.length > 0 && <p className="text-[17px]">What cost you most: {bad.map((x) => low(x.reason)).join('; ')}.</p>}
    <section><h2 className="mb-3">Three clubs still want you</h2><div className="grid gap-4 md:grid-cols-3">{offers.map((j) => { const o = s.clubs[j.clubId], l = s.leagues[o.leagueId], p = leagueTable(s, l.id).findIndex((x) => x.clubId === o.id) + 1; return <article key={j.clubId} className="bg-stand rounded-lg p-4 grid gap-3 content-between"><div className="flex items-center gap-3"><Crest club={o} size={52} /><h3>{o.name}</h3></div><p className="text-[15px]">{ordinal(p)} in the {l.name}.<br />{money(o.transferBudget)} for transfers.<br />{money(j.wage)} a week for you.</p><Button tone="club" onClick={() => { act((g) => takeJob(g, o.id)); nav().go('hub'); void nav().persist(true); }}>Take over at {o.short}</Button></article>; })}</div></section>
    <div><Button tone="ghost" onClick={() => nav().quit()}>Leave it there and go to the main menu</Button></div></div></Modal>;
}
