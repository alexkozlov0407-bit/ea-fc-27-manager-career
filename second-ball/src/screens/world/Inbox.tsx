import { useEffect, useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import type { Mail, NewsItem } from '../../engine/types';
import { act, nav, useGame, useStore } from '../../store/game';
import { resolveMail } from '../../engine/inbox';
import { fmtDay, fmtLong } from '../../engine/util';
import { Button, ClubLink, Empty, Page, PlayerLink, Tabs, cx } from '../../ui/kit';
import { Crest, Face } from '../../ui/art';
import { FixtureRow } from './bits';
const TAGS: Record<Mail['tag'], string> = { board: 'Board', transfer: 'Transfers', squad: 'Squad', academy: 'Academy', medical: 'Medical', press: 'Press', competition: 'Competitions', staff: 'Staff', job: 'Jobs' };
const KINDS: Record<NewsItem['kind'], string> = { result: 'Results', transfer: 'Transfers', injury: 'Injuries', manager: 'Managers', award: 'Awards', feature: 'Features' };
export function Inbox() {
  const [s] = useGame(), at = useStore((g) => g.tab.inbox) ?? '', news = at.startsWith('news'), [filter, setFilter] = useState<string>('all'), set = (t: string) => nav().setTab('inbox', t);
  const mails = s.mail.filter((m) => (filter === 'all' ? true : filter === 'unread' ? !m.read : m.tag === filter)), items = s.news.filter((n) => filter === 'all' || n.kind === filter);
  const mail = news ? null : s.mail.find((m) => String(m.id) === at) ?? null, item = news ? s.news.find((n) => 'news-' + n.id === at) ?? null : null, open = !!(mail || item);
  useEffect(() => { if (mail && !mail.read) act(() => { mail.read = true; }); }, [mail?.id]);
  const chips = news ? KINDS : TAGS, have = new Set<string>(news ? s.news.map((n) => n.kind) : s.mail.map((m) => m.tag)), n = s.mail.filter((m) => !m.read).length;
  const remove = (m: Mail) => { act((x) => { x.mail = x.mail.filter((y) => y !== m); }); set(''); };
  const list = news ? items : mails;
  return <Page fill title="Inbox" right={!news && n > 0 && <Button onClick={() => act((x) => x.mail.forEach((m) => { m.read = true; }))}>Mark all read</Button>} tabs={<Tabs value={news ? 'news' : 'mail'} onChange={(t) => { setFilter('all'); set(t === 'news' ? 'news' : ''); }} items={[{ id: 'mail', label: 'Messages', count: n }, { id: 'news', label: 'News' }]} />}>
    <div className="h-full grid lg:grid-cols-[minmax(320px,420px)_1fr] gap-6 min-h-0">
      <div className={cx('flex flex-col min-h-0', open && 'max-lg:hidden')}>
        <div className="flex gap-1 overflow-x-auto flex-none pb-2 [&>*]:flex-none">{[['all', 'All'], ...(news ? [] : [['unread', 'Unread']]), ...Object.entries(chips).filter(([k]) => have.has(k))].map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={cx('px-3 min-h-9 rounded text-[15px] whitespace-nowrap', filter === k ? 'bg-seat font-semibold' : 'text-mist hover:text-chalk')}>{l}</button>)}</div>
        <ul className="scroll flex-1 min-h-0">{news ? items.map((x) => <li key={x.id}><button onClick={() => set('news-' + x.id)} className={cx('w-full text-left px-3 py-2.5 rounded border-b border-line/40', item === x ? 'bg-seat' : 'hover:bg-stand')}><span className={cx('block', x.big ? 'display text-[23px]' : 'font-semibold')}>{x.headline}</span><span className="text-[14px] text-mist">{fmtDay(x.day)}</span></button></li>) : mails.map((m) => <li key={m.id}><button onClick={() => set(String(m.id))} className={cx('w-full text-left flex gap-3 px-3 py-2.5 rounded border-b border-line/40', mail === m ? 'bg-seat' : 'hover:bg-stand')}><span className={cx('w-2 h-2 rounded-full mt-2 flex-none', !m.read ? 'bg-flag' : m.actions?.length && !m.answered ? 'bg-warn' : 'bg-transparent')} /><span className="flex-1"><span className={cx('block truncate', !m.read && 'font-bold')}>{m.subject}</span><span className="flex justify-between gap-2 text-[14px] text-mist"><span className="truncate">{m.from}</span><span className="whitespace-nowrap">{m.actions?.length && !m.answered ? 'Needs an answer' : fmtDay(m.day)}</span></span></span></button></li>)}{!list.length && <li><Empty>{filter === 'unread' ? 'You are up to date.' : 'Nothing here yet.'}</Empty></li>}</ul></div>
      <article className={cx('min-h-0 scroll bg-stand rounded-lg', !open && 'max-lg:hidden')}>
        {mail ? <div className="p-5 md:p-8 max-w-[760px]"><Button size="sm" tone="ghost" className="lg:hidden -ml-3 mb-3" onClick={() => set('')}><ArrowLeft size={18} />Messages</Button>
          <div className="flex items-start gap-4"><div className="flex-1"><h2 className="!text-[36px]">{mail.subject}</h2><p className="text-mist mt-2">{mail.from}, {fmtLong(mail.day)}</p></div>{mail.playerId != null && s.players[mail.playerId] ? <Face player={s.players[mail.playerId]} size={76} /> : mail.clubId != null && s.clubs[mail.clubId] ? <Crest club={s.clubs[mail.clubId]} size={68} /> : null}</div>
          <p className="mt-6 text-[17px] whitespace-pre-line max-w-[64ch]">{mail.body}</p>
          {mail.fixtureId != null && s.fixtures[mail.fixtureId] && <div className="mt-5 bg-pit rounded p-1 max-w-md"><FixtureRow f={s.fixtures[mail.fixtureId]} date /></div>}
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-5">{mail.playerId != null && s.players[mail.playerId] && <PlayerLink p={s.players[mail.playerId]} short={false} className="underline" />}{mail.clubId != null && s.clubs[mail.clubId] && <ClubLink c={s.clubs[mail.clubId]} name="full" />}</div>
          {mail.answered ? <p className="mt-6 text-good font-semibold">{mail.answered}</p> : mail.actions?.length ? <div className="flex flex-wrap gap-2 mt-6">{mail.actions.map((a, i) => <Button key={a.id} tone={i ? 'plain' : 'flag'} onClick={() => act((x) => resolveMail(x, mail.id, a.id))}>{a.label}</Button>)}</div> : null}
          <div className="flex flex-wrap gap-2 mt-8 pt-4 border-t border-line">{mail.dealId != null && s.deals.some((d) => d.id === mail.dealId) && <Button onClick={() => nav().open({ kind: 'deal', id: mail.dealId! })}>Open the talks</Button>}<Button tone="ghost" onClick={() => remove(mail)}><Trash2 size={18} />Delete</Button></div></div>
          : item ? <div className="p-5 md:p-8 max-w-[760px]"><Button size="sm" tone="ghost" className="lg:hidden -ml-3 mb-3" onClick={() => set('news')}><ArrowLeft size={18} />News</Button><div className="flex items-start gap-5"><div className="flex-1"><h2 style={{ fontSize: 'clamp(38px,4.4vw,62px)', lineHeight: 0.94, textWrap: 'balance' }}>{item.headline}</h2><p className="text-mist mt-3">{fmtLong(item.day)}</p></div>{item.clubId != null && s.clubs[item.clubId] && <Crest club={s.clubs[item.clubId]} size={88} className="max-sm:!w-14" />}</div><p className="mt-6 text-[17px] whitespace-pre-line max-w-[64ch]">{item.body}</p><div className="flex flex-wrap gap-x-6 gap-y-2 mt-6">{item.playerId != null && s.players[item.playerId] && <PlayerLink p={s.players[item.playerId]} short={false} face />}{item.clubId != null && s.clubs[item.clubId] && <ClubLink c={s.clubs[item.clubId]} name="full" />}</div></div>
            : <Empty>{news ? 'Pick a story to read it.' : list.length ? 'Pick a message to read it.' : 'No messages to read.'}</Empty>}
      </article></div></Page>;
}
