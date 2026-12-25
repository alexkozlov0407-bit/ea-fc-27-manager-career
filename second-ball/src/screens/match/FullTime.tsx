import { useState, type ReactNode } from 'react';
import type { Fixture, Save } from '../../engine/types';
import { compName } from '../../engine/season';
import { fmtDate } from '../../engine/util';
import { fullName } from '../../engine/ratings';
import { nav } from '../../store/game';
import { Face } from '../../ui/art';
import { Panel, Seg, ratingTone } from '../../ui/kit';
import { Feed, Momentum, OtherResults, Ratings, Score, StatBars, goalsBy, nameIn } from './parts';
/** Scoreline, stats, ratings and story of a finished match. Used at full time and for reports. */
export function Summary({ s, f, momentum, others }: { s: Save; f: Fixture; momentum?: number[]; others?: boolean }) {
  const r = f.result!, h = s.clubs[f.home], a = s.clubs[f.away], mine = f.away === s.clubId ? a.id : h.id, [side, setSide] = useState(mine), best = r.motm != null ? s.players[r.motm] : null;
  const story: ReactNode = r.events.length ? <div className="scroll max-h-[420px] pr-1"><Feed events={r.events} s={s} all={false} /></div> : r.goals.length || r.cards.length ? <ul>{[...r.goals.map((g) => ({ min: g.min, c: g.clubId, t: `${nameIn(s, r, g.playerId)}${g.kind === 'own' ? ' own goal' : g.kind === 'penalty' ? ' from the spot' : g.kind === 'header' ? ' with a header' : ' scores'}${g.assistId ? `, set up by ${nameIn(s, r, g.assistId)}` : ''}` })), ...r.cards.map((c) => ({ min: c.min, c: 0, t: `${nameIn(s, r, c.playerId)} ${c.red ? 'sent off' : 'booked'}` }))].sort((x, y) => x.min - y.min).map((e, i) => <li key={i} className="flex gap-3 py-2 border-b border-line/50"><b className="display text-[18px] w-8 text-right text-mist">{e.min}'</b><span>{e.t}{e.c ? <span className="text-mist"> for {s.clubs[e.c].short}</span> : null}</span></li>)}</ul> : <p className="text-mist">No goals and no cards. A quiet one.</p>;
  return <><Score s={s} h={h} a={a} r={r} label={compName(s, f)} />
    <div className="sm:hidden grid grid-cols-2 gap-3 px-4 pt-3 text-[14px]">{[h, a].map((c, i) => <ul key={c.id} className={i ? 'text-right' : ''}>{goalsBy(s, r, c.id).map((g) => <li key={g.id + g.mins[0]}>{g.name} <span className="text-mist">{g.mins.join(', ')}</span></li>)}</ul>)}</div>
    <p className="px-4 md:px-7 pt-4 text-mist">{f.label}, {fmtDate(f.day)}. {f.neutral ? 'Neutral ground' : h.stadium}, {r.attendance.toLocaleString('en-GB')} watching.</p>
    <div className="grid gap-4 p-4 md:px-7 lg:grid-cols-3 items-start">
      <div className="grid gap-4">{best && <Panel><button onClick={() => nav().open({ kind: 'player', id: best.id })} className="flex items-center gap-4 text-left w-full"><Face player={best} size={76} /><div className="flex-1"><div className="text-mist text-[14px]">Best on the pitch</div><div className="display text-[29px]">{fullName(best)}</div></div><b className="display text-[46px]" style={{ color: ratingTone(r.ratings[best.id]) }}>{r.ratings[best.id]?.toFixed(1)}</b></button></Panel>}<Panel title="How it went">{story}</Panel></div>
      <Panel title="The numbers"><StatBars st={r.stats} h={h} a={a} />{momentum && momentum.length > 10 && <div className="mt-5"><Momentum data={momentum} h={h} a={a} /></div>}</Panel>
      <div className="grid gap-4"><Panel title="Ratings" right={<Seg label="Team" items={[{ id: h.id, label: h.code }, { id: a.id, label: a.code }]} value={side} onChange={setSide} />}><Ratings s={s} f={f} clubId={side} /></Panel>{others && <Panel title="Elsewhere today"><OtherResults s={s} f={f} /></Panel>}</div>
    </div></>;
}
