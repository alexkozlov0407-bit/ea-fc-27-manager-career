// Canvas painter for the live match. Reads the engine every frame; React never touches it.
import { DT, LEN, WID, type Agent, type LiveMatch } from '../../engine/match/live';
import { lum } from '../../engine/world';
import type { Club, Kit } from '../../engine/types';

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const far = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.hypot((x[0] - y[0]) * 0.8, x[1] - y[1], (x[2] - y[2]) * 0.7); };
const TURF = '#3f7a45';
/** Home wears the home kit; the visitors change if it clashes with the hosts or the grass. */
export function chooseKits(h: Club, a: Club): [Kit, Kit] { const hk = h.kits[0], best = [0, 1, 2].map((i) => ({ k: a.kits[i], s: far(a.kits[i].shirt, hk.shirt) + Math.min(60, far(a.kits[i].shirt, TURF)) * 0.4 - i * 14 })); const own = best[0]; return [hk, own.s > 130 ? own.k : best.sort((x, y) => y.s - x.s)[0].k]; }

export class Painter {
  private bg: HTMLCanvasElement | null = null; private w = 0; private h = 0; private dpr = 1; private scale = 1; private ox = 0; private oy = 0; private trail: { x: number; y: number; z: number }[] = []; private vertical = false; private seed: number[];
  constructor(private cv: HTMLCanvasElement, private m: LiveMatch, private kits: [Kit, Kit]) { this.seed = Array.from({ length: 1400 }, (_, i) => Math.abs(Math.sin(i * 127.1) * 43758.5) % 1); }
  resize(w: number, h: number) {
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1); this.w = w; this.h = h; this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.vertical = h > w * 1.1;
    const L = this.vertical ? h : w, S = this.vertical ? w : h, mL = 7, mS = 5.5; this.scale = Math.min(L / (LEN + mL * 2), S / (WID + mS * 2)); this.ox = (w - (this.vertical ? WID : LEN) * this.scale) / 2; this.oy = (h - (this.vertical ? LEN : WID) * this.scale) / 2; this.paintBg();
  }
  private X(x: number, y: number) { return this.ox + (this.vertical ? WID - y : x) * this.scale; }
  private Y(x: number, y: number) { return this.oy + (this.vertical ? x : y) * this.scale; }
  private paintBg() {
    const c = document.createElement('canvas'); c.width = this.cv.width; c.height = this.cv.height; const g = c.getContext('2d')!; g.scale(this.dpr, this.dpr); const s = this.scale, { w, h } = this;
    g.fillStyle = '#0c120f'; g.fillRect(0, 0, w, h);
    // the crowd: dots in both clubs' colours, thinning with attendance
    const full = this.m.attendance / this.m.teams[0].club.capacity, home = this.m.teams[0].club.colors, away = this.m.teams[1].club.colors, st = Math.max(5, s * 1.15); let i = 0;
    for (let y = st / 2; y < h; y += st) for (let x = st / 2; x < w; x += st) { const r = this.seed[(i * 7 + Math.floor(y)) % 1400], r2 = this.seed[(i++ * 13) % 1400]; if (r > full) continue; const awayEnd = this.vertical ? y > h * 0.8 && x > w * 0.6 : x > w * 0.8 && y < h * 0.3, col = r2 < 0.42 ? (awayEnd ? away : home)[r2 < 0.24 ? 0 : 1] : ['#4c5750', '#66726a', '#39443d', '#7b6a5a'][Math.floor(r2 * 40) % 4]; g.globalAlpha = 0.34 + r2 * 0.3; g.fillStyle = col; g.beginPath(); g.arc(x + (r - 0.5) * 2, y + (r2 - 0.5) * 2, st * 0.34, 0, 7); g.fill(); } g.globalAlpha = 1;
    const box = (x0: number, y0: number, x1: number, y1: number) => { const a = this.X(x0, y0), b = this.Y(x0, y0), c2 = this.X(x1, y1), d = this.Y(x1, y1); return [Math.min(a, c2), Math.min(b, d), Math.abs(c2 - a), Math.abs(d - b)] as const; };
    // boards and run-off
    g.fillStyle = home[0]; g.fillRect(...box(-4.6, -4, LEN + 4.6, WID + 4)); g.fillStyle = '#2f5f38'; g.fillRect(...box(-4, -3.4, LEN + 4, WID + 3.4));
    for (let k = 0; k < 18; k++) { g.fillStyle = k % 2 ? '#417d47' : '#3a7241'; const a = (k * LEN) / 18; g.fillRect(...box(a, -3.4, a + LEN / 18 + 0.05, WID + 3.4)); }
    g.globalAlpha = 0.05; for (let k = 0; k < 9; k++) if (k % 2) { g.fillStyle = '#fff'; g.fillRect(...box(0, (k * WID) / 9, LEN, ((k + 1) * WID) / 9)); } g.globalAlpha = 1;
    // worn grass in the goalmouths
    for (const x of [3, LEN - 3]) { const gr = g.createRadialGradient(this.X(x, 34), this.Y(x, 34), 0, this.X(x, 34), this.Y(x, 34), 9 * s); gr.addColorStop(0, 'rgba(150,140,80,.28)'); gr.addColorStop(1, 'rgba(150,140,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    // chalk
    g.strokeStyle = 'rgba(244,248,238,.86)'; g.lineWidth = Math.max(1.2, s * 0.16); const R = (a: number, b: number, c3: number, d: number) => g.strokeRect(...box(a, b, c3, d)), arc = (x: number, y: number, r: number, a0 = 0, a1 = 7) => { g.beginPath(); const o = this.vertical ? Math.PI / 2 : 0; g.arc(this.X(x, y), this.Y(x, y), r * s, a0 + o, a1 + o); g.stroke(); }, dot = (x: number, y: number) => { g.fillStyle = 'rgba(244,248,238,.9)'; g.beginPath(); g.arc(this.X(x, y), this.Y(x, y), Math.max(1.6, s * 0.28), 0, 7); g.fill(); };
    R(0, 0, LEN, WID); g.beginPath(); g.moveTo(this.X(52.5, 0), this.Y(52.5, 0)); g.lineTo(this.X(52.5, WID), this.Y(52.5, WID)); g.stroke(); arc(52.5, 34, 9.15); dot(52.5, 34); const q = Math.acos(5.5 / 9.15); R(0, 13.84, 16.5, 54.16); R(LEN - 16.5, 13.84, LEN, 54.16); R(0, 24.84, 5.5, 43.16); R(LEN - 5.5, 24.84, LEN, 43.16); dot(11, 34); dot(LEN - 11, 34); arc(11, 34, 9.15, -q, q); arc(LEN - 11, 34, 9.15, Math.PI - q, Math.PI + q);
    arc(0, 0, 1, 0, Math.PI / 2); arc(LEN, 0, 1, Math.PI / 2, Math.PI); arc(LEN, WID, 1, Math.PI, Math.PI * 1.5); arc(0, WID, 1, -Math.PI / 2, 0);
    for (const x of [0, LEN]) { const o = x ? 2 : -2; g.fillStyle = 'rgba(240,244,236,.14)'; g.fillRect(...box(x, 30.34, x + o, 37.66)); g.lineWidth = Math.max(0.6, s * 0.05); g.strokeStyle = 'rgba(240,244,236,.4)'; for (let y = 30.34; y <= 37.7; y += 0.92) { g.beginPath(); g.moveTo(this.X(x, y), this.Y(x, y)); g.lineTo(this.X(x + o, y), this.Y(x + o, y)); g.stroke(); } g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.8, s * 0.26); R(x, 30.34, x + o, 37.66); }
    // floodlights from the four corners, dusk between
    g.globalCompositeOperation = 'soft-light'; for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.62); gr.addColorStop(0, 'rgba(255,252,225,.5)'); gr.addColorStop(1, 'rgba(255,252,225,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } g.globalCompositeOperation = 'source-over';
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.68); v.addColorStop(0, 'rgba(6,12,8,0)'); v.addColorStop(1, 'rgba(6,12,8,.5)'); g.fillStyle = v; g.fillRect(0, 0, w, h); this.bg = c;
  }
  /** a = 0..1 between the previous and current engine step. */
  draw(a: number, calm: boolean) {
    const g = this.cv.getContext('2d'); if (!g || !this.bg) return; const m = this.m, s = this.scale, L = (p: number, c: number) => p + (c - p) * a; g.setTransform(1, 0, 0, 1, 0, 0);
    const since = m.lastGoal ? (m.steps - m.lastGoal.step + a) * DT : 99, shake = !calm && since < 0.5 ? (0.5 - since) * 9 : 0; g.drawImage(this.bg, shake * Math.sin(since * 60), shake * Math.cos(since * 71)); g.scale(this.dpr, this.dpr);
    const r = Math.max(7.6, s * 1.28), P = (x: number, y: number) => [this.X(x, y), this.Y(x, y)] as const, b = m.ball, bx = L(b.px, b.x), by = L(b.py, b.y), bz = L(b.pz, b.z);
    const list = m.agents.filter((q) => q.on && !q.red).sort((p, q) => p.y - q.y);
    for (const q of list) { const [x, y] = P(L(q.px, q.x), L(q.py, q.y)); g.fillStyle = 'rgba(5,14,8,.34)'; g.beginPath(); g.ellipse(x + r * 0.35, y + r * 0.55, r * 1.02, r * 0.72, 0, 0, 7); g.fill(); }
    const actor = m.holder ?? m.dead?.taker ?? m.pens?.taker ?? null, tgt = m.flight?.to ?? null;
    if (actor) { const [x, y] = P(L(actor.px, actor.x), L(actor.py, actor.y)); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, r * 1.55, 0, 7); g.stroke(); }
    for (const q of list) this.player(g, q, ...P(L(q.px, q.x), L(q.py, q.y)), r);
    // ball with trail, shadow and height
    this.trail.push({ x: bx, y: by, z: bz }); if (this.trail.length > 9) this.trail.shift(); const br = Math.max(2.7, s * 0.46) * (1 + Math.min(0.9, bz * 0.09)); if (m.flight && !calm) this.trail.forEach((t, i) => { const [x, y] = P(t.x, t.y); g.fillStyle = `rgba(255,255,255,${i * 0.032})`; g.beginPath(); g.arc(x, y - t.z * s * 0.45, br * (i / 9), 0, 7); g.fill(); });
    const [X, Y] = P(bx, by); g.fillStyle = 'rgba(5,12,8,.45)'; g.beginPath(); g.ellipse(X + 1 + bz * s * 0.18, Y + 2 + bz * s * 0.12, br, br * 0.7, 0, 0, 7); g.fill(); const Yb = Y - bz * s * 0.45; g.fillStyle = '#fff'; g.strokeStyle = '#151a16'; g.lineWidth = 1.1; g.beginPath(); g.arc(X, Yb, br, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#1d241f'; g.beginPath(); g.arc(X + Math.cos(bx * 2) * br * 0.35, Yb + Math.sin(by * 2 + bx) * br * 0.35, br * 0.34, 0, 7); g.fill();
    for (const q of [actor, tgt]) if (q && (q.on || q === actor)) { const [x, y] = P(L(q.px, q.x), L(q.py, q.y)); this.tag(g, m.label(q.p), x, y - r * 1.6 - 6, q === actor); }
    if (since < 3.6 && m.lastGoal && !m.pens) this.goalFlash(g, since, calm);
  }
  private player(g: CanvasRenderingContext2D, q: Agent, x: number, y: number, r: number) {
    const base = q.slot === 0 ? this.keeper(q.team) : this.kits[q.team], light = lum(base.shirt) > 0.5, A = q.face + (this.vertical ? Math.PI / 2 : 0);
    g.fillStyle = light ? '#18201b' : '#f4f7f0'; g.beginPath(); g.moveTo(x + Math.cos(A) * r * 1.5, y + Math.sin(A) * r * 1.5); g.arc(x, y, r * 1.16, A + 0.5, A - 0.5 + Math.PI * 2); g.closePath(); g.fill(); // outline with a facing notch
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = base.shirt; g.fillRect(x - r, y - r, r * 2, r * 2); g.fillStyle = base.trim;
    if (base.pattern === 'stripes' || base.pattern === 'pinstripe') { g.globalAlpha = 0.85; g.fillRect(x - r * 0.95, y - r, r * 0.38, r * 2); g.fillRect(x + r * 0.57, y - r, r * 0.38, r * 2); } else if (base.pattern === 'hoops' || base.pattern === 'band') { g.globalAlpha = 0.85; g.fillRect(x - r, y - r, r * 2, r * 0.45); g.fillRect(x - r, y + r * 0.55, r * 2, r * 0.45); } else if (base.pattern === 'halves') g.fillRect(x + r * 0.35, y - r, r, r * 2); else if (base.pattern === 'sleeves') { g.fillRect(x - r, y - r, r * 0.42, r * 2); g.fillRect(x + r * 0.58, y - r, r * 0.42, r * 2); } else if (base.pattern === 'sash') { g.translate(x, y); g.rotate(-0.8); g.fillRect(-r * 1.2, r * 0.45, r * 2.4, r * 0.4); }
    g.restore(); g.font = `800 ${Math.round(r * 1.25)}px "Sofia Sans Extra Condensed Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 2.6; g.lineJoin = 'round'; g.strokeStyle = base.shirt; g.strokeText(String(q.p.squadNo || ''), x, y + 0.5); g.fillStyle = light ? '#141a16' : '#fff'; g.fillText(String(q.p.squadNo || ''), x, y + 0.5);
    if (q.yellow) { g.fillStyle = '#ffd43b'; g.fillRect(x + r * 0.75, y - r * 1.35, r * 0.42, r * 0.6); } if (q.hurt) { g.fillStyle = '#ff5d5d'; g.fillRect(x - r * 1.25, y - r * 1.05, r * 0.7, r * 0.2); g.fillRect(x - r, y - r * 1.3, r * 0.2, r * 0.7); }
  }
  private keepers: Kit[] = []; private keeper(k: number): Kit { if (!this.keepers.length) { const used = [this.kits[0].shirt, this.kits[1].shirt, TURF], pool = ['#f5a3c7', '#f7e463', '#2b2f36', '#59d0e0', '#f58b3c']; for (let i = 0; i < 2; i++) { const c = pool.sort((a, b) => Math.min(...used.map((u) => far(b, u))) - Math.min(...used.map((u) => far(a, u))))[0]; used.push(c); this.keepers.push({ shirt: c, trim: '#111', shorts: c, socks: c, pattern: 'plain' }); } } return this.keepers[k]; }
  private tag(g: CanvasRenderingContext2D, text: string, x: number, y: number, main: boolean) { g.font = `700 ${main ? 14 : 12.5}px "Sofia Sans Variable", sans-serif`; const w = g.measureText(text).width + 10, X = Math.max(w / 2 + 2, Math.min(this.w - w / 2 - 2, x)), Y = Math.max(11, y); g.fillStyle = main ? 'rgba(12,18,14,.86)' : 'rgba(12,18,14,.5)'; g.beginPath(); g.roundRect(X - w / 2, Y - 10, w, 19, 3); g.fill(); g.fillStyle = main ? '#fff' : '#dbe5dc'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, X, Y); }
  private goalFlash(g: CanvasRenderingContext2D, t: number, calm: boolean) {
    const m = this.m, T = m.teams[m.lastGoal!.team].club, k = this.kits[m.lastGoal!.team], inn = calm ? 1 : Math.min(1, t / 0.28), out = t > 3.1 ? (3.6 - t) / 0.5 : 1, e = 1 - (1 - inn) ** 3, H = Math.min(150, this.h * 0.3), y = this.h / 2 - H / 2; g.save(); g.globalAlpha = Math.max(0, out);
    const [x0, w] = [this.w * (1 - e) * (m.lastGoal!.team ? 1 : -1), this.w]; g.fillStyle = k.shirt; g.fillRect(x0, y, w, H); g.fillStyle = k.trim; g.fillRect(x0, y, w, 7); g.fillRect(x0, y + H - 7, w, 7);
    if (!calm) for (let i = 0; i < 46; i++) { const a = this.seed[i] * 6.28, d = (40 + this.seed[i + 60] * this.w * 0.5) * Math.min(1, t * 1.1), X = this.w / 2 + Math.cos(a) * d, Y = this.h / 2 + Math.sin(a) * d * 0.7 + t * t * 14; g.fillStyle = i % 2 ? k.shirt : k.trim; g.save(); g.translate(X, Y); g.rotate(t * 4 + i); g.fillRect(-5, -2.500, 10, 5); g.restore(); }
    g.fillStyle = lum(k.shirt) > 0.5 ? '#10160f' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${H * 0.52}px "Sofia Sans Extra Condensed Variable", sans-serif`; g.fillText(`${T.short} score`, x0 + w / 2, y + H * 0.4, w * 0.9); const goal = m.goals[m.goals.length - 1], p = m.s.players[goal.playerId]; g.font = `600 ${Math.max(15, H * 0.15)}px "Sofia Sans Variable", sans-serif`; g.fillText(`${p.first} ${p.last}${goal.kind === 'own' ? ' (own goal)' : ''}, ${goal.min}'`, x0 + w / 2, y + H * 0.75, w * 0.9); g.restore();
  }
}
