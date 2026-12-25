// Shared UI pieces. Use these before writing new ones.
import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Club, Player, Pos } from '../engine/types';
import { fullName, shortName } from '../engine/ratings';
import { nav } from '../store/game';
import { Crest, Face } from './art';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export { cx };
type BP = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'flag' | 'club' | 'plain' | 'ghost' | 'bad'; size?: 'sm' | 'md' | 'lg' };
/** One 'flag' button per view: the main action. */
export function Button({ tone = 'plain', size = 'md', className, ...p }: BP) {
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded font-semibold transition-[filter,background-color] active:translate-y-px whitespace-nowrap', size === 'sm' ? 'px-3 min-h-9 text-[14px]' : size === 'lg' ? 'px-6 min-h-13 text-lg' : 'px-4 min-h-11 text-[15px]', { flag: 'bg-flag text-ink hover:brightness-110', club: 'bg-club text-onclub hover:brightness-110', plain: 'bg-seat text-chalk hover:brightness-125', ghost: 'text-mist hover:text-chalk hover:bg-seat', bad: 'bg-seat text-bad hover:brightness-125' }[tone], className)} />;
}
/** Raised surface. Keep nesting to one level: inside a Panel separate things with space or a `border-line` rule, not another Panel. */
export function Panel({ title, right, children, className, pad = true, style }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean; style?: CSSProperties }) {
  return <section className={cx('bg-stand rounded-lg flex flex-col', className)} style={style}>{(title || right) && <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2"><h3>{title}</h3>{right}</header>}<div className={cx('flex-1 min-h-0', pad && 'px-4 pb-4', pad && !title && !right && 'pt-4')}>{children}</div></section>;
}
/** Screen wrapper: title row, optional tabs, scrolling body. */
export function Page({ title, sub, right, tabs, children, fill }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; tabs?: ReactNode; children: ReactNode; fill?: boolean }) {
  return <div className="h-full flex flex-col rise"><header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-4 md:px-7 pt-5 pb-3"><div><h1>{title}</h1>{sub && <p className="text-mist mt-1.5">{sub}</p>}</div>{right && <div className="flex flex-wrap items-center gap-2">{right}</div>}</header>{tabs && <div className="px-4 md:px-7">{tabs}</div>}<div className={cx('flex-1 min-h-0 px-4 md:px-7 py-4', fill ? 'overflow-hidden' : 'scroll')}>{children}</div></div>;
}
export function Tabs<T extends string>({ items, value, onChange }: { items: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return <div role="tablist" className="flex gap-1 overflow-x-auto [&>*]:flex-none border-b border-line" onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.stopPropagation(); const i = items.findIndex((x) => x.id === value); onChange(items[(i + d + items.length) % items.length].id); }}>{items.map((t) => <button key={t.id} role="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)} className={cx('px-3.5 min-h-11 whitespace-nowrap border-b-[3px] -mb-px font-semibold', t.id === value ? 'border-clubink text-chalk' : 'border-transparent text-mist hover:text-chalk')}>{t.label}{t.count ? <span className="ml-1.5 text-[13px] bg-seat rounded-full px-1.5 py-0.5">{t.count}</span> : null}</button>)}</div>;
}
export function Seg<T extends string | number>({ items, value, onChange, label }: { items: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void; label?: string }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex bg-pit rounded p-1 gap-0.5 max-w-full overflow-x-auto [&>*]:flex-none">{items.map((t) => <button key={t.id} role="radio" aria-checked={t.id === value} onClick={() => onChange(t.id)} className={cx('px-3 min-h-9 rounded-sm text-[15px] whitespace-nowrap', t.id === value ? 'bg-seat text-chalk font-semibold' : 'text-mist hover:text-chalk')}>{t.label}</button>)}</div>;
}
export function Slider({ value, onChange, min = 0, max = 100, step = 1, label, left, right, id }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string; left?: ReactNode; right?: ReactNode; id?: string }) {
  return <label className="block"><span className="flex justify-between text-[15px]"><span>{label}</span></span><input id={id} type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} />{(left || right) && <span className="flex justify-between text-[13px] text-mist -mt-1"><span>{left}</span><span>{right}</span></span>}</label>;
}
export function Bar({ value, max = 100, tone, h = 6, className }: { value: number; max?: number; tone?: string; h?: number; className?: string }) { const p = Math.max(0, Math.min(100, (value / max) * 100)); return <div className={cx('bg-pit rounded-full overflow-hidden', className)} style={{ height: h }}><div className="h-full rounded-full" style={{ width: p + '%', background: tone ?? (p >= 70 ? 'var(--color-good)' : p >= 45 ? 'var(--color-warn)' : 'var(--color-bad)') }} /></div>; }
/** Big number with a label under it. */
export function Stat({ v, k, tone }: { v: ReactNode; k: ReactNode; tone?: string }) { return <div><div className="display text-[34px]" style={{ color: tone }}>{v}</div><div className="text-[14px] text-mist mt-1">{k}</div></div>; }
export const ovrTone = (v: number) => (v >= 85 ? '#d6f59a' : v >= 78 ? '#9fe0a0' : v >= 70 ? '#b9d9c0' : v >= 62 ? '#d9d6b4' : v >= 54 ? '#e2bf93' : '#d89a8b');
/** Overall rating figure. */
export function Ovr({ v, size = 22 }: { v: number; size?: number }) { return <span className="display inline-block text-center" style={{ fontSize: size, color: ovrTone(v), minWidth: size * 0.95 }}>{Math.round(v)}</span>; }
export const POS_TONE: Record<Pos, string> = { GK: '#e8b04b', RB: '#7db4e6', CB: '#7db4e6', LB: '#7db4e6', DM: '#86cf9b', CM: '#86cf9b', AM: '#86cf9b', RW: '#f08f7a', LW: '#f08f7a', ST: '#f08f7a' };
export function PosTag({ pos }: { pos: Pos }) { return <span className="inline-block w-8 text-center text-[13px] font-bold rounded-sm py-0.5" style={{ background: POS_TONE[pos] + '26', color: POS_TONE[pos] }}>{pos}</span>; }
export const ratingTone = (r: number) => (r >= 8 ? 'var(--color-good)' : r >= 7 ? '#b8d98c' : r >= 6.2 ? 'var(--color-chalk)' : r >= 5.5 ? 'var(--color-warn)' : 'var(--color-bad)');
export function Form({ form }: { form: ('W' | 'D' | 'L')[] }) { return <span className="inline-flex gap-1">{form.slice(-5).map((r, i) => <span key={i} className="w-5 h-5 rounded-sm text-[12px] font-bold grid place-items-center text-ink" style={{ background: { W: 'var(--color-good)', D: 'var(--color-mist)', L: 'var(--color-bad)' }[r] }}>{r}</span>)}</span>; }
export function PlayerLink({ p, face = false, short = true, className }: { p: Player; face?: boolean; short?: boolean; className?: string }) { return <button type="button" onClick={(e) => { e.stopPropagation(); nav().open({ kind: 'player', id: p.id }); }} className={cx('inline-flex items-center gap-2 font-semibold hover:underline text-left', className)}>{face && <Face player={p} size={32} />}<span className="truncate">{short ? shortName(p) : fullName(p)}</span></button>; }
export function ClubLink({ c, size = 22, name = 'short', className }: { c: Club; size?: number; name?: 'short' | 'full' | 'code' | 'none'; className?: string }) { return <button type="button" onClick={(e) => { e.stopPropagation(); nav().open({ kind: 'club', id: c.id }); }} className={cx('inline-flex items-center gap-2 hover:underline text-left', className)}><Crest club={c} size={size} />{name !== 'none' && <span className="truncate">{name === 'full' ? c.name : name === 'code' ? c.code : c.short}</span>}</button>; }
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) { return <div className="grid place-items-center text-center gap-3 py-10 px-4 text-mist"><p className="max-w-md">{children}</p>{action}</div>; }
/** Dialog layer. size 'full' covers the screen. Escape closes. */
export function Modal({ title, children, onClose, size = 'md', footer, right }: { title?: ReactNode; children: ReactNode; onClose?: () => void; size?: 'sm' | 'md' | 'lg' | 'full'; footer?: ReactNode; right?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); useEffect(() => { ref.current?.focus(); }, []);
  return <div className={cx('fixed inset-0 z-40 grid place-items-center', size === 'full' ? 'grid-rows-[minmax(0,1fr)]' : 'bg-black/60 p-3')} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}><div ref={ref} tabIndex={-1} role="dialog" aria-modal className={cx('pop bg-stand flex flex-col outline-none', size === 'full' ? 'w-full h-full bg-turf' : 'rounded-lg w-full max-h-[calc(100dvh-24px)]', { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-6xl', full: '' }[size])}>{(title || onClose) && <header className="flex items-center gap-3 px-5 py-3 border-b border-line"><h2 className="flex-1">{title}</h2>{right}{onClose && <button aria-label="Close" onClick={onClose} className="grid place-items-center w-11 h-11 -mr-2 rounded text-mist hover:text-chalk hover:bg-seat"><X size={22} /></button>}</header>}<div className="flex-1 min-h-0 scroll p-5">{children}</div>{footer && <footer className="px-5 py-3 border-t border-line flex flex-wrap justify-end gap-2">{footer}</footer>}</div></div>;
}
