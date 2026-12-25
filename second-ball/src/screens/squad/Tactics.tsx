import { useEffect, useRef, useState, type PointerEvent as PE } from 'react';
import { Copy, Pencil, Plus, Shuffle, Trash2, TriangleAlert } from 'lucide-react';
import type { Duty, Player, Pos, Save, Slot, Tactic } from '../../engine/types';
import { FORMATIONS, ROLES, STYLES, applyStyle, autoPick, fillTakers, lineupProblems, roleById, rolesFor, setFormation } from '../../engine/tactics';
import { available, fullName, lineRatings, ovrAt, shortName, userSquad, posFit } from '../../engine/ratings';
import { clamp } from '../../engine/util';
import { act, nav, useGame } from '../../store/game';
import { Bar, Button, Empty, Modal, Ovr, Page, Panel, PosTag, Seg, Slider, Tabs, cx, ovrTone } from '../../ui/kit';
import { Face } from '../../ui/art';
import { PitchLines, Select, Status, condTone, POS_NAME } from './parts';

type Phase = 'set' | 'with' | 'without';
type Sel = { slot: number } | { id: number } | null;
type Drop = { slot: number } | { bench: number } | { res: true } | { grass: [number, number] };
const DUTY: Record<Duty, [string, string]> = { defend: ['Hold', 'Stays behind the ball.'], support: ['Support', 'Joins in, gets back.'], attack: ['Attack', 'Goes forward at every chance.'] };

/** Where a slot really ends up with or without the ball. Uses the same role hints as the match engine. */
export function shape(t: Tactic, sl: Slot, phase: Phase): [number, number] {
  if (phase === 'set') return [sl.x, sl.y];
  const r = roleById(sl.role), gk = sl.pos === 'GK', side = Math.sign(sl.x - 50), wide = Math.abs(sl.x - 50) > 18 ? 1 : 0.35, spread = phase === 'with' ? 0.76 + t.width / 210 : 0.6 + t.width / 480 - (t.onLoss === 'regroup' ? 0.03 : 0);
  if (gk) return [50, 4 + (phase === 'with' ? 5 : 1) * r.push * 2 + t.line * 0.03];
  if (phase === 'with') { const d = sl.duty === 'attack' ? 1.35 : sl.duty === 'defend' ? 0.45 : 1; return [clamp(50 + (sl.x - 50) * spread - side * r.tuck * 15 * wide, 9, 91), clamp(sl.y + 8 + r.push * 17 * d + (sl.duty === 'attack' ? 3 : 0) + r.runs * 3 + t.mentality * 2.2 + (t.line - 50) * 0.08, 10, 90)]; }
  const deep = 0.66 + t.line / 480 + t.press / 900; return [clamp(50 + (sl.x - 50) * spread, 10, 90), clamp(sl.y * deep + 2 + r.press * 4 + (t.press - 50) * 0.04 + t.mentality * 1.2, 9, 88)];
}
/** Position name for a spot on the grass. */
function posAt(x: number, y: number): Pos {
  const wide = x < 24 ? 'L' : x > 76 ? 'R' : ''; if (y < 33) return wide === 'L' ? 'LB' : wide === 'R' ? 'RB' : 'CB';
  if (wide) return y < 50 ? (wide === 'L' ? 'LB' : 'RB') : wide === 'L' ? 'LW' : 'RW'; if (y < 43) return 'DM'; if (y < 58) return 'CM'; if (y < 74) return 'AM'; return 'ST';
}
function put(s: Save, t: Tactic, from: Sel, to: Drop) {
  if (!from) return; const id = 'id' in from ? from.id : t.xi[from.slot], a = 'slot' in from ? from.slot : id != null ? t.xi.indexOf(id) : -1, bi = id != null ? t.bench.indexOf(id) : -1;
  if ('slot' in to) { if (id == null) return; const other = t.xi[to.slot]; if (other === id) return; if (a >= 0) t.xi[a] = other; else if (bi >= 0) { if (other != null) t.bench[bi] = other; else t.bench.splice(bi, 1); } t.xi[to.slot] = id; }
  else if ('bench' in to) { if (id == null) return; const other = t.bench[to.bench]; if (other === id) return; if (a >= 0) t.xi[a] = other ?? null; else if (bi >= 0) t.bench.splice(bi, 1); if (other != null) { const k = t.bench.indexOf(other); if (bi >= 0) t.bench.splice(Math.min(to.bench, t.bench.length), 0, id); else t.bench[k] = id; } else if (t.bench.length < 9) t.bench.push(id); }
  else if ('res' in to) { if (a >= 0) t.xi[a] = null; if (bi >= 0) t.bench.splice(bi, 1); }
  else if ('slot' in from && from.slot > 0) { const sl = t.slots[from.slot]; sl.x = Math.round(clamp(to.grass[0], 9, 91)); sl.y = Math.round(clamp(to.grass[1], 13, 90)); const pos = posAt(sl.x, sl.y); if (pos !== sl.pos) { sl.pos = pos; if (!roleById(sl.role).pos.includes(pos)) { const r = rolesFor(pos)[0]; sl.role = r.id; if (!r.duties.includes(sl.duty)) sl.duty = r.duties[Math.min(1, r.duties.length - 1)]; } } t.formation = 'Custom'; t.familiarity = Math.max(10, t.familiarity - 1); }
  fillTakers(s, t);
}

export function Tactics() {
  const [s] = useGame(), [view, setView] = useState(s.activeTactic), t = s.tactics.find((x) => x.id === view) ?? s.tactics[0], [sel, setSel] = useState<Sel>(null), [swap, setSwap] = useState(false), [phase, setPhase] = useState<Phase>('set'), [side, setSide] = useState<'role' | 'team' | 'takers'>('team'), [ask, setAsk] = useState<'rename' | 'delete' | null>(null);
  const pitch = useRef<HTMLDivElement>(null), drag = useRef<{ from: NonNullable<Sel>; x: number; y: number; on: boolean } | null>(null), [ghost, setGhost] = useState<{ x: number; y: number; id: number | null } | null>(null), justDragged = useRef(false);
  const squad = userSquad(s), problems = lineupProblems(s, t), lines = lineRatings(s, t), active = t.id === s.activeTactic, P = (id: number | null) => (id != null ? s.players[id] : null);
  const spots = spread(t, phase);
  const edit = (fn: (t: Tactic, s: Save) => void) => act((x) => fn(x.tactics.find((q) => q.id === t.id)!, x));
  const move = (from: Sel, to: Drop) => { edit((q, x) => put(x, q, from, to)); setSwap(false); };
  const slotSel = sel && 'slot' in sel ? sel.slot : -1, idSel = sel && 'id' in sel ? sel.id : null;
  const tapSlot = (i: number) => { if (idSel != null) { move(sel, { slot: i }); setSel({ slot: i }); } else if (swap && slotSel >= 0 && slotSel !== i) { move(sel, { slot: i }); setSel({ slot: i }); } else { setSel({ slot: i }); setSide('role'); } };
  const tapId = (id: number, drop: Drop) => { if (slotSel >= 0 && side === 'role') { move({ id }, { slot: slotSel }); return; } if (idSel === id) setSel(null); else if (idSel != null) { move(sel, drop); setSel(null); } else setSel({ id }); };

  // Dragging: pointer events so it works with touch. A press that never moves stays a click.
  const down = (from: NonNullable<Sel>) => (e: PE) => { if (e.button) return; justDragged.current = false; drag.current = { from, x: e.clientX, y: e.clientY, on: false }; };
  useEffect(() => {
    const mv = (e: PointerEvent) => { const d = drag.current; if (!d) return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return; d.on = true; e.preventDefault(); setGhost({ x: e.clientX, y: e.clientY, id: 'id' in d.from ? d.from.id : t.xi[d.from.slot] }); };
    const upp = (e: PointerEvent) => {
      const d = drag.current; drag.current = null; setGhost(null); if (!d?.on) return; justDragged.current = true; setTimeout(() => (justDragged.current = false), 0);
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]'), k = el?.dataset.drop; if (!k) return; const [kind, n] = k.split(':');
      if (kind === 'slot') { move(d.from, { slot: +n }); setSel({ slot: +n }); } else if (kind === 'bench') move(d.from, { bench: +n }); else if (kind === 'res') move(d.from, { res: true });
      else if (kind === 'grass' && phase === 'set') { const b = pitch.current!.getBoundingClientRect(); if ('slot' in d.from) { move(d.from, { grass: [((e.clientX - b.x) / b.width) * 100, fromTop((e.clientY - b.y) / b.height)] }); setSel(d.from); } }
    };
    const cancel = () => { drag.current = null; setGhost(null); };
    addEventListener('pointermove', mv, { passive: false }); addEventListener('pointerup', upp); addEventListener('pointercancel', cancel); return () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upp); removeEventListener('pointercancel', cancel); };
  });
  const guard = (fn: () => void) => () => { if (!justDragged.current) fn(); };
  const inUse = new Set<number>([...t.xi.filter((x): x is number => x != null), ...t.bench]), selPos = slotSel >= 0 ? t.slots[slotSel].pos : null;
  const reserves = squad.filter((p) => !inUse.has(p.id)).sort((a, b) => (selPos ? ovrAt(b, selPos) - ovrAt(a, selPos) : b.ovr - a.ovr));
  const add = () => { const id = 'p' + Date.now().toString(36); act((x) => x.tactics.push({ ...structuredClone(t), id, name: `${t.name} copy` })); setView(id); };

  return <Page fill title="Tactics" sub={active ? 'This plan is used for the next match.' : `Next match uses ${s.tactics.find((x) => x.id === s.activeTactic)?.name}.`}
    right={<>{!active && <Button tone="flag" onClick={() => { act((x) => (x.activeTactic = t.id)); nav().say(`${t.name} is now your match plan`); }}>Use this plan</Button>}<Select label="Formation" value={t.formation} onChange={(f) => { if (f !== 'Custom') edit((q, x) => setFormation(x, q, f)); }} items={[...(FORMATIONS[t.formation] ? [] : [{ id: 'Custom', label: 'Custom shape' }]), ...Object.keys(FORMATIONS).map((f) => ({ id: f, label: f }))]} />
      <PickMenu onPick={(m) => { edit((q, x) => autoPick(x, q, userSquad(x), m)); nav().say({ best: 'Strongest side picked', fresh: 'Freshest side picked', rotate: 'Regulars rested' }[m]); }} /></>}
    tabs={<div className="flex items-center border-b border-line gap-1"><div className="flex-1 min-w-0 -mb-px"><Tabs items={s.tactics.map((x) => ({ id: x.id, label: <>{x.name}{x.id === s.activeTactic && <span className="ml-2 text-[13px] text-clubink">in use</span>}</> }))} value={t.id} onChange={(v) => { setView(v); setSel(null); }} /></div>
      <Icon label="Rename plan" onClick={() => setAsk('rename')}><Pencil size={18} /></Icon><Icon label={s.tactics.length >= 5 ? 'Five plans is the limit' : 'Duplicate plan'} disabled={s.tactics.length >= 5} onClick={add}><Copy size={18} /></Icon><Icon label={active ? 'The plan in use cannot be deleted' : 'Delete plan'} disabled={active || s.tactics.length < 2} onClick={() => setAsk('delete')}><Trash2 size={18} /></Icon></div>}>
    <div className="h-full overflow-y-auto xl:overflow-hidden grid gap-4 content-start max-xl:auto-rows-max xl:content-stretch xl:grid-rows-[minmax(0,1fr)] md:grid-cols-[minmax(0,1.25fr)_minmax(230px,1fr)] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,.86fr)_minmax(0,1.05fr)]">
      {/* pitch */}
      <div className="flex flex-col min-h-0 max-xl:min-h-fit gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 justify-between"><Seg label="Phase" value={phase} onChange={setPhase} items={[{ id: 'set', label: 'Set-up' }, { id: 'with', label: 'With ball' }, { id: 'without', label: 'Without' }]} />
          <div className="flex gap-3 text-[14px] text-mist">{([['Attack', lines.att], ['Middle', lines.mid], ['Back', lines.def]] as const).map(([k, v]) => <span key={k} className="flex items-baseline gap-1.5">{k}<Ovr v={v} size={24} /></span>)}</div></div>
        <div ref={pitch} data-drop="grass" className="relative rounded-lg overflow-hidden flex-1 min-h-[520px] md:min-h-[600px] xl:min-h-0 select-none touch-pan-y"><PitchLines />
          {phase !== 'set' && <Arrows t={t} spots={spots} />}
          {t.slots.map((sl, i) => <Token key={i} i={i} sl={sl} at={spots[i]} p={P(t.xi[i])} cap={t.captain != null && t.captain === t.xi[i]} on={slotSel === i} swap={swap || idSel != null} down={down({ slot: i })} tap={guard(() => tapSlot(i))} nudge={(dx, dy) => { if (phase !== 'set') return; move({ slot: i }, { grass: [sl.x + dx, sl.y + dy] }); setSel({ slot: i }); setSide('role'); }} dim={ghost?.id != null && ghost.id === t.xi[i]} />)}</div>
        {problems.length > 0 && <div role="alert" className="flex gap-2 text-[15px] text-warn"><TriangleAlert size={18} className="flex-none mt-0.5" /><span>{problems.slice(0, 3).join('. ')}{problems.length > 3 ? ` and ${problems.length - 3} more` : ''}.</span></div>}
      </div>
      {/* people */}
      <Panel pad={false} className="min-h-0 max-md:max-h-[560px]" title={<>Bench <span className="text-mist font-normal text-[15px]">{t.bench.length} of 9</span></>} right={<span className="text-[14px] text-mist">{selPos ? `Rated at ${selPos}` : 'Natural position'}</span>}>
        <div className="h-full scroll pb-2"><ul>{Array.from({ length: Math.min(9, t.bench.length + 1) }, (_, i) => { const p = P(t.bench[i] ?? null); return p ? <Row key={p.id} p={p} pos={selPos} drop={`bench:${i}`} on={idSel === p.id} down={down({ id: p.id })} tap={guard(() => tapId(p.id, { bench: i }))} /> : <li key="empty" data-drop={`bench:${i}`}><button className="w-full text-left px-4 min-h-11 text-[15px] text-mist hover:bg-seat" onClick={() => { if (sel) { move(sel, { bench: i }); setSel(null); } else nav().say('Pick a player first, then choose this seat'); }}>Free seat on the bench</button></li>; })}</ul>
          <h3 className="px-4 pt-4 pb-1" data-drop="res:0">Not in the squad</h3><ul data-drop="res:0" className="min-h-12">{reserves.map((p) => <Row key={p.id} p={p} pos={selPos} drop="res:0" on={idSel === p.id} down={down({ id: p.id })} tap={guard(() => { if (idSel != null && idSel !== p.id && !reserves.some((r) => r.id === idSel)) { const b = t.bench.indexOf(idSel); if (b >= 0) move({ id: p.id }, { bench: b }); setSel(null); } else tapId(p.id, { res: true }); })} />)}{!reserves.length && <li className="px-4 py-2 text-mist text-[15px]">Everyone is involved.</li>}</ul></div>
      </Panel>
      {/* detail */}
      <Panel pad={false} className="min-h-0 md:col-span-2 xl:col-span-1"><div className="h-full flex flex-col"><div className="px-3 pt-1"><Tabs value={side} onChange={setSide} items={[{ id: 'role', label: 'Player' }, { id: 'team', label: 'Team' }, { id: 'takers', label: 'Set pieces' }]} /></div>
        <div className="flex-1 min-h-0 scroll p-4">{side === 'role' ? (slotSel >= 0 ? <RolePane s={s} t={t} i={slotSel} edit={edit} swap={swap} setSwap={setSwap} out={() => { move({ slot: slotSel }, { res: true }); }} /> : idSel != null ? <Empty action={<Button onClick={() => nav().open({ kind: 'player', id: idSel })}>Open profile</Button>}>{fullName(s.players[idSel])} is selected. Choose a place on the pitch or bench.</Empty> : <Empty>Choose a player on the pitch to set their role.</Empty>) : side === 'team' ? <TeamPane t={t} edit={edit} /> : <Takers s={s} t={t} edit={edit} />}</div></div></Panel>
    </div>
    {ghost && <div className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 opacity-90" style={{ left: ghost.x, top: ghost.y }}>{ghost.id != null ? <Face player={s.players[ghost.id]} size={54} /> : <div className="w-12 h-12 rounded border-2 border-dashed border-chalk" />}</div>}
    {ask === 'rename' && <Rename name={t.name} onClose={() => setAsk(null)} onSave={(n) => { edit((q) => (q.name = n)); setAsk(null); }} />}
    {ask === 'delete' && <Modal size="sm" title={`Delete ${t.name}?`} onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>Keep it</Button><Button tone="bad" onClick={() => { act((x) => (x.tactics = x.tactics.filter((q) => q.id !== t.id))); setView(s.activeTactic); setAsk(null); }}>Delete plan</Button></>}>The line-up, roles and instructions in this plan will be gone.</Modal>}
  </Page>;
}
/** Token places for a phase, nudged apart so no name plate hides another player. */
export function spread(t: Tactic, phase: Phase): [number, number][] {
  const a = t.slots.map((sl) => [...shape(t, sl, phase)] as [number, number]); if (phase === 'set') return a;
  const W = 18, H = 17.5, gk = t.slots.findIndex((x) => x.pos === 'GK'); if (gk >= 0) a[gk][1] = Math.min(a[gk][1], 9);
  for (let n = 0; n < 60; n++) for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const dx = a[j][0] - a[i][0], dy = a[j][1] - a[i][1], ox = W - Math.abs(dx), oy = H - Math.abs(dy); if (ox <= 0 || oy <= 0) continue;
    const k = ox / W < oy / H && Math.abs(dx) > 1 ? 0 : 1, m = ((k ? oy : ox) / 2) * ((k ? dy : dx) < 0 ? -1 : 1), fi = i === gk ? 0 : j === gk ? 2 : 1;
    a[i][k] -= m * fi; a[j][k] += m * (2 - fi); for (const q of [i, j]) if (q !== gk) { a[q][0] = clamp(a[q][0], 9, 91); a[q][1] = clamp(a[q][1], 10, 90); }
  }
  return a;
}
// The goal line sits a little inside the frame, so slot y 0-100 maps to 92%-3% from the top.
const top = (y: number) => 92.5 - y * 0.9, fromTop = (f: number) => (92.5 - f * 100) / 0.9;
const Icon = ({ label, children, ...p }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean }) => <button {...p} title={label} aria-label={label} className="grid place-items-center w-11 h-11 rounded text-mist hover:text-chalk hover:bg-seat flex-none">{children}</button>;

function Token({ i, sl, at, p, cap, on, swap, down, tap, dim, nudge }: { i: number; sl: Slot; at: [number, number]; p: Player | null; cap: boolean; on: boolean; swap: boolean; down: (e: PE) => void; tap: () => void; dim: boolean; nudge: (dx: number, dy: number) => void }) {
  const v = p ? ovrAt(p, sl.pos) : 0, out = p && posFit(p, sl.pos) < 0.93, bad = p && !available(p);
  return <button data-drop={`slot:${i}`} data-slot={i} aria-pressed={on} aria-label={`${sl.pos}, ${p ? `${fullName(p)}, ${v}` : 'empty'}, ${roleById(sl.role).name}`} onPointerDown={down} onClick={tap} onKeyDown={(e) => { const d = ({ ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); nudge(...d); } }} onDragStart={(e) => e.preventDefault()} className="absolute flex flex-col items-center touch-none -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-500 ease-out group w-[74px] sm:w-[92px]" style={{ left: at[0] + '%', top: top(at[1]) + '%', opacity: dim ? 0.35 : 1, zIndex: on ? 5 : 2 }}>
    <span className={cx('relative rounded', on ? 'ring-[3px] ring-chalk' : swap ? 'ring-2 ring-chalk/50 ring-dashed' : 'group-hover:ring-2 ring-chalk/70')}>{p ? <Face player={p} size={40} className={cx('sm:!w-[46px] sm:!h-[46px]', bad && 'grayscale')} /> : <span className="grid place-items-center w-[40px] h-[40px] sm:w-[46px] sm:h-[46px] rounded border-2 border-dashed border-chalk/70 bg-turf/50"><Plus size={20} /></span>}
      <span className="absolute -left-4 -top-1.5 bg-pit rounded-sm px-1 pt-1 pb-0.5 text-center"><span className="display block text-[20px] leading-[.85]" style={{ color: out ? 'var(--color-warn)' : ovrTone(v) }}>{p ? v : ''}</span><span className="block text-[12px] leading-none font-semibold text-mist mt-0.5">{sl.pos}</span></span>{cap && <span title="Captain" className="absolute -right-2 -top-2 bg-warn text-ink text-[12px] font-bold w-5 h-5 grid place-items-center rounded-full">C</span>}{bad && <span className="absolute right-0 bottom-0 bg-pit rounded-sm p-0.5"><Status p={p!} size={15} /></span>}</span>
    <span className="mt-0.5 max-w-full bg-pit/90 rounded-sm px-1.5 pt-0.5 pb-1 text-center"><span className="block truncate text-[13px] sm:text-[14px] font-semibold leading-tight">{p ? p.last : 'Empty'}</span>{p && <Bar value={p.fitness} tone={condTone(p.fitness)} h={3} className="mt-0.5 !bg-seat" />}</span>
  </button>;
}
function Arrows({ t, spots }: { t: Tactic; spots: [number, number][] }) {
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>{t.slots.map((sl, i) => { const [x, y] = spots[i], a = [sl.x, top(sl.y)], b = [x, top(y)]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 3) return null; return <g key={i} stroke="#f0f4ec" strokeOpacity=".75" fill="none"><path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} strokeWidth="2.5" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" /><circle cx={a[0]} cy={a[1]} r=".9" fill="#f0f4ec" stroke="none" /></g>; })}</svg>;
}
function Row({ p, pos, on, drop, down, tap }: { p: Player; pos: Pos | null; on: boolean; drop: string; down: (e: PE) => void; tap: () => void }) {
  return <li data-drop={drop} data-player={p.id}><button onPointerDown={down} onClick={tap} aria-pressed={on} className={cx('w-full flex items-center gap-2.5 px-4 min-h-12 text-left touch-pan-y', on ? 'bg-club text-onclub' : 'hover:bg-seat')}><Face player={p} size={32} /><PosTag pos={p.pos} /><span className={cx('flex-1 truncate font-semibold', !available(p) && 'opacity-60')}>{shortName(p)}</span><Status p={p} /><Bar value={p.fitness} tone={condTone(p.fitness)} h={5} className="w-9 flex-none" /><Ovr v={pos ? ovrAt(p, pos) : p.ovr} /></button></li>;
}
function PickMenu({ onPick }: { onPick: (m: 'best' | 'fresh' | 'rotate') => void }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null); useEffect(() => { if (!open) return; const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) set(false); }; addEventListener('pointerdown', f); return () => removeEventListener('pointerdown', f); }, [open]);
  return <div ref={ref} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); set(false); } }}><Button aria-expanded={open} onClick={() => set(!open)}><Shuffle size={18} />Pick for me</Button>{open && <div role="menu" className="pop absolute right-0 top-full mt-1 z-20 w-64 bg-seat rounded-lg shadow-xl py-1.5">{([['best', 'Strongest side', 'Best rating in every place'], ['fresh', 'Freshest legs', 'Leaves out anyone tired'], ['rotate', 'Rest the regulars', 'Gives others a game']] as const).map(([k, a, b]) => <button key={k} role="menuitem" onClick={() => { set(false); onPick(k); }} className="block w-full text-left px-4 py-2 hover:bg-line"><b className="block font-semibold">{a}</b><span className="text-[14px] text-mist">{b}</span></button>)}</div>}</div>;
}
function Rename({ name, onSave, onClose }: { name: string; onSave: (n: string) => void; onClose: () => void }) { const [v, set] = useState(name); return <Modal size="sm" title="Rename plan" onClose={onClose}><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}><input id="plan-name" autoFocus maxLength={24} aria-label="Plan name" className="flex-1" value={v} onChange={(e) => set(e.target.value)} /><Button type="submit" tone="flag" disabled={!v.trim()}>Save</Button></form></Modal>; }

type Edit = (fn: (t: Tactic, s: Save) => void) => void;
function RolePane({ s, t, i, edit, swap, setSwap, out }: { s: Save; t: Tactic; i: number; edit: Edit; swap: boolean; setSwap: (b: boolean) => void; out: () => void }) {
  const sl = t.slots[i], p = t.xi[i] != null ? s.players[t.xi[i]!] : null, role = roleById(sl.role), fam = p ? Math.round(p.roleFam[sl.role] ?? 35) : 0, fit = p ? posFit(p, sl.pos) : 1;
  return <div className="space-y-5">
    <div className="flex items-center gap-3">{p ? <Face player={p} size={62} /> : null}<div className="flex-1"><h2>{p ? fullName(p) : 'Nobody picked'}</h2><p className="text-mist text-[15px] mt-1">{POS_NAME[sl.pos]}{p ? fit === 1 ? ', natural here' : fit > 0.9 ? ', can cover here' : ', out of position' : ''}</p></div>{p && <Ovr v={ovrAt(p, sl.pos)} size={40} />}</div>
    {p ? <div className="flex flex-wrap gap-2"><Button size="sm" tone={swap ? 'club' : 'plain'} onClick={() => setSwap(!swap)}>{swap ? 'Now choose a player' : 'Swap with another'}</Button><Button size="sm" onClick={() => nav().open({ kind: 'player', id: p.id })}>Profile</Button><Button size="sm" tone="ghost" onClick={out}>Leave out</Button></div> : <p className="text-mist">Choose someone from the bench or reserves, or drag them here.</p>}
    <p className="text-mist text-[14px] !mt-2.5">Drag the player to change where they stand, or use the arrow keys.</p>
    <div><h3 className="mb-2">Role</h3><div role="radiogroup" aria-label="Role" className="grid gap-1">{rolesFor(sl.pos).map((r) => <button key={r.id} role="radio" aria-checked={r.id === sl.role} onClick={() => edit((q) => { q.slots[i].role = r.id; if (!r.duties.includes(q.slots[i].duty)) q.slots[i].duty = r.duties[Math.min(1, r.duties.length - 1)]; })} className={cx('text-left rounded px-3 py-2', r.id === sl.role ? 'bg-seat' : 'hover:bg-seat/60')}><span className="flex justify-between gap-3"><b className="font-semibold">{r.name}</b>{p && <span className="text-[14px] text-mist">{famWord(p.roleFam[r.id] ?? 35)}</span>}</span><span className="block text-[15px] text-mist">{r.text}</span></button>)}</div></div>
    <div><h3 className="mb-2">Duty</h3><Seg label="Duty" value={sl.duty} onChange={(d) => edit((q) => { q.slots[i].duty = d; })} items={role.duties.map((d) => ({ id: d, label: DUTY[d][0] }))} /><p className="text-mist text-[15px] mt-1.5">{DUTY[sl.duty][1]}</p></div>
    {p && <div><div className="flex justify-between text-[15px] mb-1.5"><span>Knows this role</span><span>{fam}%</span></div><Bar value={fam} /><p className="text-[14px] text-mist mt-1.5">Grows with matches in the role, faster with role study in training.</p></div>}
  </div>;
}
const famWord = (v: number) => (v >= 85 ? 'Second nature' : v >= 60 ? 'Comfortable' : v >= 40 ? 'Knows it' : 'New to it');
const three = (v: number, a: string, b: string, c: string) => (v < 35 ? a : v > 65 ? c : b);
function TeamPane({ t, edit }: { t: Tactic; edit: Edit }) {
  const set = <K extends keyof Tactic>(k: K) => (v: Tactic[K]) => edit((q) => { q[k] = v; });
  const S = ({ k, label, l, r, say }: { k: 'press' | 'line' | 'width' | 'tempo' | 'directness'; label: string; l: string; r: string; say: string }) => <div><Slider id={'ti-' + k} label={label} value={t[k]} onChange={set(k)} left={l} right={r} /><p className="text-[15px] text-mist mt-1">{say}</p></div>;
  return <div className="space-y-5">
    <div><h3 className="mb-2">Start from a style</h3><div className="grid grid-cols-2 gap-1.5">{STYLES.map((x) => { const on = (Object.keys(x.set) as (keyof typeof x.set)[]).every((k) => t[k] === x.set[k]); return <button key={x.id} aria-pressed={on} onClick={() => { edit((q) => applyStyle(q, x.id)); nav().say(`${x.name} applied`); }} className={cx('text-left rounded p-3', on ? 'bg-club text-onclub' : 'bg-seat hover:brightness-125')}><b className="display text-[20px] block">{x.name}</b><span className={cx('text-[14px] leading-snug block mt-1', !on && 'text-mist')}>{x.text}</span></button>; })}</div></div>
    <div><Slider id="ti-mentality" label="Mentality" min={-2} max={2} value={t.mentality} onChange={set('mentality')} left="Shut the door" right="All out" /><p className="text-[15px] text-mist mt-1">{['Everyone behind the ball. Few chances at either end.', 'Careful. Full-backs wait before going.', 'Balanced risk.', 'Front foot. More bodies in their half.', 'Everything forward. Expect a wild match.'][t.mentality + 2]}</p></div>
    {S({ k: 'press', label: 'Pressing', l: 'Sit off', r: 'Hunt', say: three(t.press, 'Saves legs, but they get time on the ball.', 'You press on triggers.', 'You win it high. Players tire sooner.') })}
    {S({ k: 'line', label: 'Defensive line', l: 'Deep', r: 'High', say: three(t.line, 'Nothing in behind, more crosses to defend.', 'A normal distance from goal.', 'Squeezes the pitch. Fast strikers will like it.') })}
    {S({ k: 'width', label: 'Width', l: 'Narrow', r: 'Wide', say: three(t.width, 'Close together in the middle, exposed out wide.', 'Uses the whole pitch when it helps.', 'Stretches them. Gaps open inside your own shape.') })}
    {S({ k: 'tempo', label: 'Tempo', l: 'Patient', r: 'Quick', say: three(t.tempo, 'Waits for the right pass.', 'Mixes it up.', 'Rushes defenders, and sometimes your own passers.') })}
    {S({ k: 'directness', label: 'Directness', l: 'Short', r: 'Long', say: three(t.directness, 'Keeps the ball. Needs good technique.', 'Goes long when short is not on.', 'Forward early. Less possession, quicker chances.') })}
    <div className="grid gap-3">{([['buildUp', 'From the back', [['short', 'Play out'], ['mixed', 'Mixed'], ['long', 'Go long']]], ['onLoss', 'When you lose it', [['counterpress', 'Win it back at once'], ['regroup', 'Get back in shape']]], ['onWin', 'When you win it', [['counter', 'Break fast'], ['keep', 'Keep it']]]] as const).map(([k, label, opts]) => <div key={k}><div className="text-[15px] mb-1">{label}</div><Seg label={label} value={t[k] as string} onChange={(v) => edit((q) => { (q as any)[k] = v; })} items={opts.map(([id, l]) => ({ id: id as string, label: l }))} /></div>)}</div>
    <div><div className="flex justify-between text-[15px] mb-1.5"><span>Squad knows this plan</span><span>{Math.round(t.familiarity)}%</span></div><Bar value={t.familiarity} /><p className="text-[14px] text-mist mt-1.5">Rises with every match and training week it is in use. Changing formation sets it back.</p></div>
  </div>;
}
function Takers({ s, t, edit }: { s: Save; t: Tactic; edit: Edit }) {
  const xi = t.xi.filter((x): x is number => x != null).map((i) => s.players[i]).filter(Boolean), rows: ['captain' | 'penalties' | 'freeKicks' | 'cornersL' | 'cornersR', string, (p: Player) => number, string][] = [
    ['captain', 'Captain', (p) => p.attrs.composure + (p.personality === 'leader' ? 15 : 0), 'Composure and leadership'], ['penalties', 'Penalties', (p) => (p.attrs.finishing + p.attrs.composure + p.attrs.setPieces * 0.6) / 2.6, 'Finishing and composure'], ['freeKicks', 'Free kicks', (p) => p.attrs.setPieces * 0.7 + p.attrs.longShots * 0.3, 'Set pieces and long shots'], ['cornersL', 'Corners from the left', (p) => (p.attrs.crossing + p.attrs.setPieces) / 2, 'Crossing and set pieces'], ['cornersR', 'Corners from the right', (p) => (p.attrs.crossing + p.attrs.setPieces) / 2, 'Crossing and set pieces']];
  if (!xi.length) return <Empty>Pick a side first.</Empty>;
  return <div className="space-y-4">{rows.map(([k, label, f, hint]) => { const sorted = [...xi].sort((a, b) => f(b) - f(a)); return <label key={k} className="block"><span className="flex justify-between gap-2 mb-1"><b className="font-semibold">{label}</b><span className="text-[14px] text-mist">{hint}</span></span><select id={'tk-' + k} className="w-full min-h-11" value={t[k] ?? ''} onChange={(e) => edit((q) => { q[k] = +e.target.value; })}>{t[k] == null && <option value="">Not chosen</option>}{sorted.map((p) => <option key={p.id} value={p.id}>{fullName(p)} ({Math.round(f(p))}){p.personality === 'leader' && k === 'captain' ? ', leader' : ''}</option>)}</select></label>; })}
    <Button onClick={() => { edit((q, x) => { q.captain = q.penalties = q.freeKicks = q.cornersL = q.cornersR = null; fillTakers(x, q); }); nav().say('Best takers chosen'); }}>Choose the best for me</Button></div>;
}
