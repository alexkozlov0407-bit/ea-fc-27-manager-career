import { useEffect } from 'react';
import { ArrowLeftRight, Building2, CalendarDays, ClipboardList, Dumbbell, House, Mail, Medal, Settings as Cog, Sprout, Trophy, Users } from 'lucide-react';
import { useGame, useStore, nav, type Overlay, type Screen } from './store/game';
import { Button, cx } from './ui/kit';
import { Crest } from './ui/art';
import { clubTheme } from './ui/theme';
import { WeekStrip } from './ui/WeekStrip';
import { useControls } from './ui/controls';
import { unread } from './engine/inbox';
import { Start } from './screens/start/Start';
import { Hub } from './screens/hub/Hub'; import { Squad } from './screens/squad/Squad'; import { Tactics } from './screens/squad/Tactics'; import { Training } from './screens/squad/Training'; import { Transfers } from './screens/transfers/Transfers'; import { Academy } from './screens/academy/Academy';
import { Competitions } from './screens/world/Competitions'; import { Calendar } from './screens/world/Calendar'; import { ClubOffice } from './screens/club/ClubOffice'; import { Inbox } from './screens/world/Inbox'; import { Career } from './screens/club/Career'; import { Settings } from './screens/world/Settings';
import { PlayerProfile } from './screens/squad/PlayerProfile'; import { ClubProfile } from './screens/world/ClubProfile'; import { DealRoom } from './screens/transfers/DealRoom'; import { MatchCentre } from './screens/match/MatchCentre'; import { MatchReport } from './screens/match/MatchReport'; import { Press } from './screens/world/Press'; import { SeasonEnd } from './screens/world/SeasonEnd'; import { Sacked } from './screens/club/Sacked';

export const SCREENS: { id: Screen; label: string; icon: typeof House; C: () => React.ReactNode }[] = [
  { id: 'hub', label: 'Home', icon: House, C: Hub }, { id: 'inbox', label: 'Inbox', icon: Mail, C: Inbox }, { id: 'squad', label: 'Squad', icon: Users, C: Squad }, { id: 'tactics', label: 'Tactics', icon: ClipboardList, C: Tactics }, { id: 'training', label: 'Training', icon: Dumbbell, C: Training },
  { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight, C: Transfers }, { id: 'academy', label: 'Academy', icon: Sprout, C: Academy }, { id: 'competitions', label: 'Competitions', icon: Trophy, C: Competitions }, { id: 'calendar', label: 'Calendar', icon: CalendarDays, C: Calendar }, { id: 'club', label: 'Club', icon: Building2, C: ClubOffice }, { id: 'career', label: 'Career', icon: Medal, C: Career }, { id: 'settings', label: 'Settings', icon: Cog, C: Settings },
];
const layer = (o: Overlay, i: number) => { const k = i + o.kind + ('id' in o ? o.id : 'fixtureId' in o ? o.fixtureId : ''); switch (o.kind) { case 'player': return <PlayerProfile key={k} id={o.id} />; case 'club': return <ClubProfile key={k} id={o.id} />; case 'deal': return <DealRoom key={k} id={o.id} />; case 'match': return <MatchCentre key={k} fixtureId={o.fixtureId} />; case 'report': return <MatchReport key={k} fixtureId={o.fixtureId} />; case 'press': return <Press key={k} />; case 'season-end': return <SeasonEnd key={k} />; case 'sacked': return <Sacked key={k} />; } };

export function App() {
  const has = useStore((g) => !!g.save), toast = useStore((g) => g.toast);
  return <>{has ? <Shell /> : <Start />}{toast && <div role="status" key={toast.id} className="pop fixed z-50 left-1/2 -translate-x-1/2 top-4 bg-chalk pointer-events-none text-ink font-semibold rounded px-4 py-2.5 shadow-xl max-w-[90vw]" style={toast.tone === 'bad' ? { background: 'var(--color-bad)' } : undefined}>{toast.text}</div>}</>;
}
function Shell() {
  const [s] = useGame(), screen = useStore((g) => g.screen), overlays = useStore((g) => g.overlays), me = s.clubs[s.clubId], n = unread(s), C = SCREENS.find((x) => x.id === screen)!.C;
  useControls();
  // keep the current screen's button in view on phones
  useEffect(() => { document.querySelector('nav.phone-nav [aria-current=page]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [screen]);
  useEffect(() => { const t = clubTheme(me.colors); for (const k in t) document.documentElement.style.setProperty(k, t[k]); document.body.classList.toggle('calm', s.settings.reducedMotion); }, [me.id, s.settings.reducedMotion]);
  return <div className="h-full grid grid-rows-[1fr_auto] md:grid-cols-[76px_1fr] xl:grid-cols-[196px_1fr]">
    <nav aria-label="Main" className="hidden md:flex flex-col bg-pit row-span-2 min-h-0"><button onClick={() => nav().open({ kind: 'club', id: me.id })} className="bg-club text-onclub flex items-center gap-3 p-3 xl:px-4 h-[76px] justify-center xl:justify-start"><Crest club={me} size={46} /><span className="hidden xl:block display text-[23px] text-left leading-[.95]">{me.short}</span></button>
      <div className="flex-1 scroll py-2">{SCREENS.map((x) => <button key={x.id} title={x.label} aria-current={x.id === screen ? 'page' : undefined} onClick={() => nav().go(x.id)} className={cx('w-full flex items-center gap-3 min-h-11 px-3 xl:px-5 justify-center xl:justify-start relative', x.id === screen ? 'bg-stand text-chalk font-semibold' : 'text-mist hover:text-chalk')}>{x.id === screen && <span className="absolute left-0 inset-y-1.5 w-1 rounded-r bg-clubink" />}<x.icon size={20} strokeWidth={1.9} /><span className="hidden xl:inline">{x.label}</span>{x.id === 'inbox' && n > 0 && <span className="absolute right-3 xl:static xl:ml-auto top-1 bg-flag text-ink text-[12px] font-bold rounded-full px-1.5">{n > 99 ? '99+' : n}</span>}</button>)}</div></nav>
    <main className="min-h-0 overflow-hidden"><C key={screen} /></main>
    <div><WeekStrip /><nav aria-label="Main" className="phone-nav md:hidden flex overflow-x-auto bg-pit">{SCREENS.map((x) => <button key={x.id} onClick={() => nav().go(x.id)} aria-current={x.id === screen ? 'page' : undefined} className={cx('flex-none w-[74px] min-h-14 grid place-items-center content-center gap-0.5 text-[12px] relative', x.id === screen ? 'text-chalk bg-stand' : 'text-mist')}><x.icon size={20} />{x.label}{x.id === 'inbox' && n > 0 && <span className="absolute top-1 right-3 bg-flag text-ink font-bold rounded-full px-1">{n}</span>}</button>)}</nav></div>
    {overlays.map(layer)}
  </div>;
}
