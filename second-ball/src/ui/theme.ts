import { lum } from '../engine/world';
const mix = (a: string, b: string, t: number) => { const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join(''); };
export { mix };
/** Text colour that reads on a fill. */
export const onColor = (h: string) => (lum(h) > 0.56 ? '#10160f' : '#ffffff');
export const readable = (h: string) => { let c = h, i = 0; while (lum(c) < 0.55 && i++ < 12) c = mix(c, '#ffffff', 0.14); return c; };
export function clubTheme([a, b]: [string, string]): Record<string, string> { const base = lum(a) < 0.1 ? (lum(b) > 0.15 && lum(b) < 0.9 ? b : '#39443e') : a; return { '--club': base, '--on-club': onColor(base), '--club-ink': readable(lum(a) < 0.1 ? b : a) }; }
