// The spine of the game: seven days ahead and the Continue button, always on screen.
import { FastForward, Pause, Play } from 'lucide-react';
import { useGame, useStore, nav } from '../store/game';
import { fixturesOn, userFixtureToday, compName } from '../engine/season';
import { windowInfo } from '../engine/world';
import { fmtDay, fmtWeekday, money, weekday } from '../engine/util';
import { Button, cx } from './kit';
import { Crest } from './art';
export function WeekStrip() {
  const [s] = useGame(), running = useStore((g) => g.running), me = s.clubs[s.clubId], today = userFixtureToday(s), win = windowInfo(s);
  return <div className="bg-pit border-t border-line flex items-stretch h-[76px]">
    <button onClick={() => nav().go('club', 'finances')} className="hidden lg:block text-left px-5 py-3 w-[190px] hover:bg-stand whitespace-nowrap"><span className="display text-[22px] block">{money(me.transferBudget)}</span><span className="text-[13px] text-mist">{win.open ? `to spend, shuts in ${win.days}d` : `to spend, opens in ${win.days}d`}</span></button>
    <ol className="flex-1 grid grid-cols-4 sm:grid-cols-7 min-w-0">{Array.from({ length: 7 }, (_, i) => { const d = s.day + i, f = fixturesOn(s, d).find((x) => x.home === me.id || x.away === me.id), o = f && s.clubs[f.home === me.id ? f.away : f.home]; return <li key={i} className={cx('border-l border-line/60 flex items-center gap-2 px-2 xl:px-3 overflow-hidden', i === 0 && 'bg-stand', i > 3 && 'max-sm:hidden')}><div className="leading-tight"><div className="text-[13px] text-mist">{i === 0 ? 'Today' : fmtWeekday(d)}</div><div className="font-semibold whitespace-nowrap text-[15px]">{fmtDay(d)}</div></div>{f && o ? <button title={`${compName(s, f)}: ${o.name} ${f.home === me.id ? 'at home' : 'away'}`} onClick={() => (f.result ? nav().open({ kind: 'report', fixtureId: f.id }) : nav().open({ kind: 'club', id: o.id }))} className="flex items-center gap-1.5 ml-auto"><Crest club={o} size={34} /><span className="hidden 2xl:block text-left text-[13px] leading-tight"><b className="block">{o.code}</b><span className="text-mist">{f.result ? `${f.result.hg}-${f.result.ag}` : f.home === me.id ? 'Home' : 'Away'}</span></span></button> : weekday(d) === 1 ? <span className="hidden xl:block ml-auto text-[13px] text-fog">Training</span> : null}</li>; })}</ol>
    <Button id="continue" tone="flag" className="!rounded-none !h-full display !text-[24px] w-[132px] sm:w-[190px]" onClick={() => (today && !running ? nav().open({ kind: 'match', fixtureId: today.id }) : void nav().play())}>{running ? <><Pause size={20} />Stop</> : today ? <><Play size={20} />Match day</> : <><FastForward size={20} />Continue</>}</Button>
  </div>;
}
