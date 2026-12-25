// The matchday programme cover. Four layouts, picked by fixture, all drawn from the two clubs' colours.
import type { Club, Fixture, Save } from '../../engine/types';
import './cover.css';
import { compName } from '../../engine/season';
import { fmtLong } from '../../engine/util';
import { lum } from '../../engine/world';
import { onColor } from '../../ui/theme';
import { Crest, KitArt } from '../../ui/art';
import { nav } from '../../store/game';
import { Button, cx } from '../../ui/kit';
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const far = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
/** Two fields that never blend into each other. */
const fields = (h: Club, a: Club): [string, string] => { const x = lum(h.colors[0]) < 0.08 ? '#1c1f22' : h.colors[0]; const opts = [a.colors[0], a.colors[1], a.kits[1].shirt, '#f0f4ec', '#22302a']; return [x, opts.find((c) => far(c, x) > 130) ?? '#f0f4ec']; };
export function Cover({ s, f }: { s: Save; f: Fixture }) {
  const h = s.clubs[f.home], a = s.clubs[f.away], [A, B] = fields(h, a), onA = onColor(A), onB = onColor(B), k = f.id % 4, days = f.day - s.day, awayKit = far(a.kits[0].shirt, h.kits[0].shirt) > 110 ? a.kits[0] : a.kits[1];
  const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
  const bg = [
    <><rect width="800" height="500" fill={A} /><path d="M470 0H800V500H330Z" fill={B} /><path d="M470 0H480L340 500H330Z" fill="#f0f4ec" /></>,
    <><rect width="800" height="500" fill={A} /><rect x="400" width="400" height="500" fill={B} /><circle cx="400" cy="250" r="170" fill="none" stroke="#f0f4ec" strokeWidth="7" /><path d="M397 0H403V500H397Z" fill="#f0f4ec" /><circle cx="400" cy="250" r="10" fill="#f0f4ec" /></>,
    <><rect width="800" height="500" fill={A} />{[0, 1, 2, 3].map((i) => <path key={i} d={`M${400 + i * 100} 0H${450 + i * 100}V500H${400 + i * 100}Z`} fill={B} />)}<path d="M450 0H800V500H450Z" fill={B} opacity=".82" /></>,
    <><rect width="800" height="500" fill={A} /><path d="M0 500L800 90V500Z" fill={B} /><path d="M0 500L800 90V104L28 500Z" fill="#f0f4ec" /></>,
  ][k];
  const name = (c: Club, on: string, right?: boolean) => <button onClick={() => nav().open({ kind: 'club', id: c.id })} className={cx('display block hover:underline decoration-4', right && 'text-right')} style={{ color: on, fontSize: `clamp(34px, ${c.short.length > 10 ? 5.4 : 8}cqw, 104px)`, lineHeight: 0.86, fontWeight: 850 }}>{c.short}</button>;
  return <section aria-label={`Next match: ${h.name} against ${a.name}`} className="relative rounded-lg overflow-hidden h-full min-h-[430px]" style={{ containerType: 'inline-size', background: A }}>
    <svg viewBox="0 0 800 500" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>{bg}</svg>
    <Crest club={h} size={420} className="absolute -left-24 -bottom-28 opacity-[.16]" /><Crest club={a} size={420} className="absolute -right-24 -bottom-28 opacity-[.16]" />
    <div className="relative h-full flex flex-col justify-between">
      <div className="flex items-start justify-between gap-6 p-5 md:p-6"><div style={{ color: onA }} className="max-w-[46%]">{name(h, onA)}<p className="mt-2 text-[15px]">{f.neutral ? 'Neutral ground' : h.stadium}</p></div><div style={{ color: onB }} className={cx('max-w-[46%] text-right', k === 3 && 'mt-0')} >{k === 3 ? <div style={{ color: onA }}>{name(a, onA, true)}<p className="mt-2 text-[15px]">Visitors</p></div> : <>{name(a, onB, true)}<p className="mt-2 text-[15px]">Visitors</p></>}</div></div>
      <div className="flex items-end justify-between px-[4%] -mb-5 -mt-12"><div className="flex items-end"><KitArt kit={h.kits[0]} size={270} number={9} className="cover-kit" /><Crest club={h} size={92} className="-ml-9 mb-9 drop-shadow-lg cover-crest" /></div><div className="flex items-end"><Crest club={a} size={92} className="-mr-9 mb-9 z-10 drop-shadow-lg cover-crest" /><KitArt kit={awayKit} size={270} number={10} className="cover-kit" /></div></div>
      <div className="bg-chalk text-ink px-5 md:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-2"><span className="display text-[34px]">{when}</span><span className="flex-1 basis-[190px] leading-snug"><b>{compName(s, f)}{f.compId !== 'FR' && `, ${f.label.toLowerCase()}`}</b><br />{fmtLong(f.day)}</span>{days === 0 ? <Button tone="flag" onClick={() => nav().open({ kind: 'match', fixtureId: f.id })}>Go to the match</Button> : <Button className="!bg-ink !text-chalk" onClick={() => void nav().play(f.day)}>Skip to match day</Button>}</div>
    </div></section>;
}
/** Between seasons there is no next match, so the club has the cover to itself. */
export function RestCover({ s, title, text, action }: { s: Save; title: string; text: string; action: React.ReactNode }) { const c = s.clubs[s.clubId]; return <section className="relative rounded-lg overflow-hidden h-full min-h-[430px] bg-club text-onclub flex flex-col justify-between p-6"><Crest club={c} size={560} className="absolute -right-32 -top-10 opacity-20" /><div className="relative"><h1 style={{ fontSize: 'clamp(52px,7vw,104px)', lineHeight: 0.86 }}>{title}</h1><p className="mt-4 text-[18px] max-w-[40ch]">{text}</p></div><div className="relative">{action}</div></section>; }
