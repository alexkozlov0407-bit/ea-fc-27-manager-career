import type { ReactNode } from 'react';
export const LO = 30, HI = 95, at = (v: number) => Math.max(0, Math.min(100, ((v - LO) / (HI - LO)) * 100));
/** Now and ceiling on one shared scale, with the first-team level as a chalk line. */
export function Reach({ ovr, pot, level }: { ovr: [number, number]; pot: [number, number]; level: number }) {
  const w = (a: number, b: number) => ({ left: at(a) + '%', width: Math.max(1.6, at(b) - at(a)) + '%' }), say = (r: [number, number]) => (r[0] === r[1] ? r[0] : `${r[0]} to ${r[1]}`);
  return <div className="w-full" aria-label={`Now ${say(ovr)}, could reach ${say(pot)}. First-team level is ${level}.`} role="img">
    <div className="relative h-4"><div className="absolute inset-x-0 top-[7px] h-[2px] bg-line" /><div className="absolute top-[7px] h-[2px] bg-clubink" style={{ left: at(ovr[1]) + '%', width: Math.max(0, at(pot[0]) - at(ovr[1])) + '%' }} /><div className="absolute top-0.5 h-3 rounded-sm bg-chalk" style={w(...ovr)} /><div className="absolute top-0.5 h-3 rounded-sm bg-clubink" style={w(...pot)} /><div className="absolute -top-0.5 h-5 w-[2px] bg-flag" style={{ left: at(level) + '%' }} /></div>
    <div className="flex justify-between text-[14px] mt-0.5"><span>Now <b>{ovr[0] === ovr[1] ? ovr[0] : `${ovr[0]}-${ovr[1]}`}</b></span><span className="text-clubink">Ceiling <b>{pot[0]}-{pot[1]}</b></span></div></div>;
}
export function Spark({ log, w = 84, h = 28 }: { log: [number, number][]; w?: number; h?: number }) {
  if (log.length < 2) return <span className="text-[13px] text-mist">New</span>; const v = log.map((x) => x[1]), a = Math.min(...v), b = Math.max(a + 4, ...v), x = (i: number) => 3 + (i / (v.length - 1)) * (w - 8), y = (n: number) => h - 4 - ((n - a) / (b - a)) * (h - 8);
  return <svg width={w} height={h} role="img" aria-label={`Rating went from ${v[0]} to ${v[v.length - 1]}`}><path d={v.map((n, i) => `${i ? 'L' : 'M'}${x(i)} ${y(n)}`).join('')} fill="none" stroke="var(--color-clubink)" strokeWidth="2" strokeLinejoin="round" /><circle cx={x(v.length - 1)} cy={y(v[v.length - 1])} r="3.500" fill="var(--color-chalk)" /></svg>;
}
export function Pips({ n, label }: { n: number; label: string }) { return <span className="inline-flex items-center gap-1" role="img" aria-label={`${label} ${n} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className="w-3 h-3 rounded-full" style={{ background: i <= n ? 'var(--color-clubink)' : 'var(--color-pit)' }} />)}</span>; }
export const Key = ({ c, children }: { c: string; children: ReactNode }) => <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm" style={{ background: c }} />{children}</span>;
