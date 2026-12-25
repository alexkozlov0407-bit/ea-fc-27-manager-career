import { useState } from 'react';
import type { Competition, Fixture, Save } from '../../engine/types';
import { winnerOf } from '../../engine/season';
import { fmtDay } from '../../engine/util';
import { useGame } from '../../store/game';
import { Crest } from '../../ui/art';
import { Seg, cx } from '../../ui/kit';
import { FixtureRow, openFixture } from './bits';
/** Rounds are drawn at random, so work back from the latest draw to put each tie beside the ones that fed it. */
export function ordered(s: Save, c: Competition): (Fixture | null)[][] {
  const fx = c.rounds.map((r) => r.fixtureIds.map((id) => s.fixtures[id])), first = Math.max(...fx.map((f, i) => f.length * 2 ** i), 2 ** (c.rounds.length - 1)), size = (i: number) => first / 2 ** i, out: (Fixture | null)[][] = c.rounds.map((_, i) => Array(size(i)).fill(null));
  let last = fx.length - 1; while (last > 0 && !fx[last].length) last--; fx[last].forEach((f, i) => (out[last][i] = f));
  for (let r = last - 1; r >= 0; r--) { const left = new Set(fx[r]); out[r + 1].forEach((f, i) => { if (!f) return; [f.home, f.away].forEach((club, k) => { const src = fx[r].find((x) => x.home === club || x.away === club); if (src) { out[r][i * 2 + k] = src; left.delete(src); } }); }); for (const f of left) { const i = out[r].indexOf(null); if (i >= 0) out[r][i] = f; } }
  return out;
}
function Tie({ f }: { f: Fixture | null }) {
  const [s] = useGame(); if (!f) return <div className="h-[58px] rounded border border-dashed border-line/70 grid place-items-center text-[13px] text-mist">To be drawn</div>;
  const w = f.result ? winnerOf(f) : null, r = f.result, mine = f.home === s.clubId || f.away === s.clubId;
  return <button onClick={() => openFixture(f)} className={cx('w-full h-[58px] rounded px-2 grid content-center gap-0.5 text-[14px] text-left hover:brightness-125', mine ? 'bg-club text-onclub' : 'bg-stand')}>{[f.home, f.away].map((id, i) => <span key={id} className={cx('flex items-center gap-1.5', w != null && w !== id && 'opacity-55', w === id && 'font-bold')}><Crest club={s.clubs[id]} size={18} /><span className="flex-1 truncate">{s.clubs[id].short}</span>{r && <span>{i ? r.ag : r.hg}{r.pens && <small> ({r.pens[i]})</small>}</span>}</span>)}</button>;
}
export function Bracket({ c }: { c: Competition }) {
  const [s] = useGame(), cols = ordered(s, c), [r, setR] = useState(() => Math.min(c.stage, c.rounds.length - 1)), h = cols[0].length * 68;
  return <><div className="md:hidden grid gap-3"><Seg label="Round" value={r} onChange={setR} items={c.rounds.map((x, i) => ({ id: i, label: x.name }))} /><p className="text-mist">{fmtDay(c.rounds[r].day)}</p>{c.rounds[r].fixtureIds.length ? <div className="bg-stand rounded-lg py-1">{c.rounds[r].fixtureIds.map((id) => <FixtureRow key={id} f={s.fixtures[id]} />)}</div> : <p className="text-mist py-6">The draw comes after the round before it.</p>}</div>
    <div className="max-md:hidden scroll"><div className="grid" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(170px, 1fr))`, minWidth: cols.length * 190 }}>{c.rounds.map((x, i) => <div key={i} className="pb-3 pr-7"><h3>{x.name}</h3><p className="text-[14px] text-mist">{fmtDay(x.day)}</p></div>)}
      {cols.map((col, i) => <div key={i} className="grid" style={{ height: h, gridAutoRows: '1fr' }}>{col.map((f, k) => <div key={k} className="relative flex items-center pr-7"><div className="w-full"><Tie f={f} /></div>
        {i < cols.length - 1 && <svg className="absolute right-0 w-7" style={{ top: k % 2 ? 0 : '50%', height: '50%' }} preserveAspectRatio="none" viewBox="0 0 28 100" aria-hidden><path d={k % 2 ? 'M0 100H14V0H28' : 'M0 0H14V100H28'} fill="none" stroke="var(--color-chalk)" strokeOpacity=".5" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>}</div>)}</div>)}</div></div></>;
}
