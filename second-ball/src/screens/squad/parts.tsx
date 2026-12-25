import { useEffect, useState } from 'react';
import { HeartPulse, OctagonAlert, TicketX } from 'lucide-react';
import type { Player, Pos, Save } from '../../engine/types';
import { clamp, fmtDay } from '../../engine/util';
import { cx } from '../../ui/kit';

export const GROUPS: { id: string; label: string; pos: Pos[] }[] = [
  { id: 'all', label: 'Everyone', pos: [] }, { id: 'gk', label: 'Goalkeepers', pos: ['GK'] }, { id: 'def', label: 'Defenders', pos: ['RB', 'CB', 'LB'] }, { id: 'mid', label: 'Midfielders', pos: ['DM', 'CM', 'AM'] }, { id: 'att', label: 'Attackers', pos: ['RW', 'LW', 'ST'] },
];
export const POS_NAME: Record<Pos, string> = { GK: 'Goalkeeper', RB: 'Right-back', CB: 'Centre-back', LB: 'Left-back', DM: 'Defensive midfield', CM: 'Central midfield', AM: 'Attacking midfield', RW: 'Right wing', LW: 'Left wing', ST: 'Striker' };
/** Where each position sits on a small pitch, in the same 0-100 space as tactic slots. */
export const POS_AT: Record<Pos, [number, number]> = { GK: [50, 5], CB: [50, 19], LB: [14, 25], RB: [86, 25], DM: [50, 36], CM: [50, 50], AM: [50, 64], LW: [15, 72], RW: [85, 72], ST: [50, 84] };

/** Chalk markings. Vertical pitch, own goal at the bottom, drawn to fill its box. */
export function PitchLines({ stripes = 10 }: { stripes?: number }) {
  return <svg viewBox="0 0 680 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>
    <rect width="680" height="1000" fill="#23573a" />{Array.from({ length: stripes }, (_, i) => i % 2 ? <rect key={i} y={(i * 1000) / stripes} width="680" height={1000 / stripes} fill="#285f40" /> : null)}
    <g fill="none" stroke="#f0f4ec" strokeOpacity=".55" strokeWidth="3" vectorEffect="non-scaling-stroke"><rect x="22" y="22" width="636" height="956" /><path d="M22 500H658" /><ellipse cx="340" cy="500" rx="86" ry="86" />
      <path d="M150 22V176H530V22M246 22V80H434V22M272 176Q340 226 408 176M150 978V824H530V978M246 978V920H434V978M272 824Q340 774 408 824" /><path d="M22 40Q40 40 40 22M640 22Q640 40 658 40M22 960Q40 960 40 978M640 978Q640 960 658 960" /></g>
    <g fill="#f0f4ec" fillOpacity=".6"><circle cx="340" cy="500" r="5" /><circle cx="340" cy="130" r="4" /><circle cx="340" cy="870" r="4" /></g></svg>;
}
/** Injury, ban or low-condition marker with a readable title. */
export function Status({ p, size = 16 }: { p: Player; size?: number }) {
  if (p.injury) return <span title={`${p.injury.name}, back around ${fmtDay(p.injury.until)}`} className="text-bad inline-flex"><HeartPulse size={size} aria-label="Injured" /></span>;
  if (p.suspended > 0) return <span title={`Suspended for ${p.suspended} more`} className="text-bad inline-flex"><TicketX size={size} aria-label="Suspended" /></span>;
  if (p.fitness < 62) return <span title={`Condition ${Math.round(p.fitness)}%`} className="text-warn inline-flex"><OctagonAlert size={size} aria-label="Tired" /></span>;
  return null;
}
export const condTone = (v: number) => (v >= 82 ? 'var(--color-good)' : v >= 65 ? 'var(--color-warn)' : 'var(--color-bad)');
export const moodWord = (m: number) => (m >= 82 ? 'Buzzing' : m >= 66 ? 'Happy' : m >= 48 ? 'Fine' : m >= 32 ? 'Low' : 'Miserable');
export const moodTone = (m: number) => (m >= 66 ? 'var(--color-good)' : m >= 48 ? 'var(--color-chalk)' : m >= 32 ? 'var(--color-warn)' : 'var(--color-bad)');
/** How well we know a player, 0-100. Own players are always 100. */
export const known = (s: Save, p: Player) => (p.clubId === s.clubId ? 100 : clamp(s.scouted[p.id] ?? 25, 0, 100));
/** Exact value or a range that narrows with scouting. The true figure is inside the range but not at its centre. */
export function fuzz(k: number, v: number, seed: number, max = 99): [number, number] {
  const w = Math.round(((100 - k) / 100) * 16); if (!w) return [Math.round(v), Math.round(v)]; const r = (Math.abs(Math.imul(seed ^ 0x9e37, 2654435761)) >>> 8) % (w + 1);
  const lo = clamp(Math.round(v) - r, 1, max); return [lo, clamp(lo + w, lo, max)];
}
export const range = ([a, b]: [number, number]) => (a === b ? String(a) : `${a}-${b}`);
export function useWide(q = '(min-width: 1080px)') { const [w, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]); return w; }
export function Select<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[]; label: string; className?: string }) { return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className={cx('min-h-11', className)}>{items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select>; }
export const signed = (v: number, d = 1) => (v > 0.04 ? '+' : v < -0.04 ? '-' : '') + Math.abs(v).toFixed(d);
