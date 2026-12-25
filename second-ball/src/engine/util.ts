import type { Save } from './types';
/** Seeded RNG living on the save (mulberry32) so careers are reproducible. */
export interface HasRng { rng: number }
export function rnd(s: HasRng): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (s: HasRng, a: number, b: number) => a + Math.floor(rnd(s) * (b - a + 1));
export const chance = (s: HasRng, p: number) => rnd(s) < p;
export const pick = <T,>(s: HasRng, a: readonly T[]): T => a[Math.floor(rnd(s) * a.length)];
export function gauss(s: HasRng, mean = 0, sd = 1) {
  const u = Math.max(1e-9, rnd(s)), v = rnd(s);
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function weighted<T>(s: HasRng, items: readonly T[], w: (t: T) => number): T {
  let total = 0; const ws = items.map((i) => { const x = Math.max(0, w(i)); total += x; return x; });
  let r = rnd(s) * total;
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}
export function shuffle<T>(s: HasRng, a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function poisson(s: HasRng, l: number) { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= rnd(s); } while (p > L); return k - 1; }
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const avg = (a: number[]) => (a.length ? sum(a) / a.length : 0);
export const nid = (s: Save) => s.nextId++;

// ---- dates: `day` = whole days since 1970-01-01 UTC ----
export const dayOf = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 864e5); // m is 1-12
export const dateOf = (day: number) => new Date(day * 864e5);
export const weekday = (day: number) => dateOf(day).getUTCDay(); // 0 = Sunday
export const ymd = (day: number) => { const d = dateOf(day); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const f = (o: Intl.DateTimeFormatOptions) => { const x = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }); return (day: number) => x.format(dateOf(day)); };
export const fmtDay = f({ day: 'numeric', month: 'short' }); // 14 Aug
export const fmtDate = f({ day: 'numeric', month: 'short', year: 'numeric' });
export const fmtLong = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const fmtWeekday = f({ weekday: 'short' });
export const fmtMonth = f({ month: 'long', year: 'numeric' });
export const ageOn = (born: number, day: number) => { const a = ymd(born), b = ymd(day); return b.y - a.y - (b.m < a.m || (b.m === a.m && b.d < a.d) ? 1 : 0); };
export const seasonLabel = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;

// ---- money: engine amounts are always EUR ----
const RATE = { EUR: 1, GBP: 0.86, USD: 1.08 } as const, SYM = { EUR: '€', GBP: '£', USD: '$' } as const;
let cur: keyof typeof RATE = 'EUR';
export const setCurrency = (c: keyof typeof RATE) => { cur = c; };
export function money(n: number): string {
  const v = Math.abs(n * RATE[cur]), s = n < 0 ? '-' : '';
  const t = v >= 1e9 ? (v / 1e9).toFixed(2) + 'bn' : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'm' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v));
  return s + SYM[cur] + t;
}
/** Round to a believable figure. */
export const nice = (n: number) => { if (n <= 0) return 0; const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1)); const st = p / 2 >= 1 ? p / 2 : 1; return Math.round(n / st) * st; };
export const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
