import { useEffect, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Player, Save } from '../../engine/types';
import { act, nav } from '../../store/game';
import { cx, ovrTone, PlayerLink, PosTag } from '../../ui/kit';
import { Face, Flag } from '../../ui/art';
import { interest, interestWord, knowledge, knowledgeRange, potentialRange, startBid, startRenewal } from '../../engine/transfers';
import { ageOn, money, nice } from '../../engine/util';

export const parseMoney = (t: string): number | null => { const m = t.replace(/[,\s€£$]/g, '').toLowerCase().match(/^(\d*\.?\d+)(k|m|bn|b)?$/); return m ? Math.round(+m[1] * ({ k: 1e3, m: 1e6, b: 1e9, bn: 1e9 }[m[2] ?? ''] ?? 1)) : null; };
/** Money entry: type 12.5m, 80k or a plain number, or step it. `paper` = sits on the light term sheet. */
export function MoneyField({ value, onChange, label, paper, disabled, max, id, hint }: { value: number; onChange: (v: number) => void; label?: string; paper?: boolean; disabled?: boolean; max?: number; id?: string; hint?: ReactNode }) {
  const show = money(value), [t, set] = useState(show); useEffect(() => set(show), [show]);
  const rate = parseMoney(money(1e6))! / 1e6, commit = () => { const v = parseMoney(t); if (v == null) set(show); else onChange(Math.min(max ?? Infinity, Math.round(v / (rate || 1)))); }, by = (k: number) => { const st = Math.max(50, Math.pow(10, Math.floor(Math.log10(Math.max(1000, value))) - 1) * (value < 3e3 ? 1 : 5)); onChange(Math.max(0, Math.min(max ?? Infinity, nice(value + k * st)))); };
  const b = cx('grid place-items-center w-11 min-h-11 flex-none disabled:opacity-40', paper ? 'bg-ink/10 hover:bg-ink/20 text-ink' : 'bg-seat hover:brightness-125');
  return <div>{label && <div className={cx('text-[14px] mb-1', paper ? 'text-ink/70' : 'text-mist')}>{label}</div>}<div className="flex rounded overflow-hidden"><button type="button" aria-label={`Lower ${label ?? 'amount'}`} disabled={disabled || value <= 0} className={b} onClick={() => by(-1)}><Minus size={16} /></button><input id={id} aria-label={label ?? 'Amount'} disabled={disabled} value={t} onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())} className={cx('w-full text-center font-bold !rounded-none !border-0', paper && '!bg-white/70 text-ink')} /><button type="button" aria-label={`Raise ${label ?? 'amount'}`} disabled={disabled} className={b} onClick={() => by(1)}><Plus size={16} /></button></div>{hint && <div className={cx('text-[13px] mt-1', paper ? 'text-ink/65' : 'text-mist')}>{hint}</div>}</div>;
}
export const tryBid = (id: number, loan = false) => { const r = act((s) => startBid(s, id, loan)); if (typeof r === 'string') nav().say(r, 'bad'); else nav().open({ kind: 'deal', id: r }); };
export const tryRenew = (id: number) => { const r = act((s) => startRenewal(s, id)); if (typeof r === 'string') nav().say(r, 'bad'); else nav().open({ kind: 'deal', id: r }); };
export const run = (fn: (s: Save) => string | null | void, ok?: string) => { const r = act(fn); if (r) nav().say(r, 'bad'); else if (ok) nav().say(ok); };
/** Rating as you know it: one number, or a range for players you have not watched. */
export function Rated({ s, p, pot, size = 20 }: { s: Save; p: Player; pot?: boolean; size?: number }) { const [a, b] = pot ? potentialRange(s, p) : knowledgeRange(s, p); return <span className="display inline-block whitespace-nowrap" title={a === b ? undefined : `Known ${Math.round(knowledge(s, p))}%. Watch the player to narrow this down`} style={{ fontSize: a === b ? size : size * 0.86, color: ovrTone((a + b) / 2) }}>{a === b ? a : `${a}-${b}`}</span>; }
export function Interest({ s, p }: { s: Save; p: Player }) { const v = interest(s, p, s.clubId); return <span style={{ color: v >= 72 ? 'var(--color-good)' : v >= 50 ? 'var(--color-chalk)' : v >= 28 ? 'var(--color-warn)' : 'var(--color-bad)' }}>{interestWord(v)}</span>; }
export function Who({ s, p, face = true, sub }: { s: Save; p: Player; face?: boolean; sub?: ReactNode }) { return <div className="flex items-center gap-2.5">{face && <Face player={p} size={38} />}<div className="leading-tight"><PlayerLink p={p} className="max-w-[170px]" /><div className="flex items-center gap-1.5 text-[13px] text-mist"><Flag nat={p.nat} size={15} />{sub ?? <>{ageOn(p.born, s.day)} yrs</>}</div></div></div>; }
export { PosTag };
/** Escape closes a dialog opened inside a screen or overlay, without closing the overlay beneath it. */
export function useEscape(fn: () => void) { useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); fn(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [fn]); }
