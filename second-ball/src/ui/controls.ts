// Keyboard and gamepad. Screens may add their own keys; they must ignore events when an input is focused.
import { useEffect } from 'react';
import { nav, type Screen } from '../store/game';
const ORDER: Screen[] = ['hub', 'inbox', 'squad', 'tactics', 'training', 'transfers', 'academy', 'competitions', 'calendar', 'club', 'career', 'settings'];
export const KEYS: [string, string, string][] = [['Continue / match day', 'Space', 'Start'], ['Back / close', 'Esc', 'B'], ['Previous / next screen', 'Q / E', 'LB / RB'], ['Jump to a screen', '1 - 9', ''], ['Move focus', 'Tab or arrows', 'D-pad'], ['Select', 'Enter', 'A'], ['Quick save', 'Ctrl + S', 'Back']];
export const typing = (e: KeyboardEvent) => /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? '');
function step(d: number) { const g = nav(); if (g.overlays.length) return; g.go(ORDER[(ORDER.indexOf(g.screen) + d + ORDER.length) % ORDER.length]); }
function back() { const g = nav(), top = g.overlays[g.overlays.length - 1]; if (top && !['match', 'season-end', 'sacked', 'press'].includes(top.kind)) g.close(); else if (!top && g.screen !== 'hub') g.go('hub'); }
function cont() { if (!nav().overlays.length) document.getElementById('continue')?.click(); }
/** Spatial focus: go to the nearest focusable element in a direction. */
export function moveFocus(dx: number, dy: number) {
  const dlg = [...document.querySelectorAll('[role=dialog]')].pop() ?? document, els = [...dlg.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,[tabindex="0"]')].filter((e) => e.offsetParent), cur = document.activeElement as HTMLElement, a = els.includes(cur) ? cur.getBoundingClientRect() : null;
  if (!a) { els[0]?.focus(); return; } let best: HTMLElement | null = null, bs = 1e9; const x = a.x + a.width / 2, y = a.y + a.height / 2;
  for (const e of els) { if (e === cur) continue; const r = e.getBoundingClientRect(), ex = r.x + r.width / 2 - x, ey = r.y + r.height / 2 - y, along = ex * dx + ey * dy, off = Math.abs(ex * dy) + Math.abs(ey * dx); if (along < 4) continue; const sc = along + off * 2.2; if (sc < bs) { bs = sc; best = e; } } best?.focus(); best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
export function useControls() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.defaultPrevented) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void nav().persist(); return; } if (e.key === 'Escape') { back(); return; } if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
      if (k === ' ' && !nav().overlays.length) { e.preventDefault(); cont(); } else if (k === 'q') step(-1); else if (k === 'e') step(1); else if (/^[1-9]$/.test(k) && !nav().overlays.length) nav().go(ORDER[+k - 1]); else if (k.startsWith('arrow')) { if ((e.target as HTMLElement)?.getAttribute?.('role') === 'tab') return; e.preventDefault(); moveFocus(k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0, k === 'arrowdown' ? 1 : k === 'arrowup' ? -1 : 0); } };
    window.addEventListener('keydown', key); let raf = 0, prev: boolean[] = [];
    const pad = () => { const p = navigator.getGamepads?.().find((x) => x); if (p) { const b = p.buttons.map((x) => x.pressed), hit = (i: number) => b[i] && !prev[i]; if (hit(9)) cont(); if (hit(1)) back(); if (hit(4)) step(-1); if (hit(5)) step(1); if (hit(8)) void nav().persist(); if (hit(0)) (document.activeElement as HTMLElement)?.click?.(); if (hit(12)) moveFocus(0, -1); if (hit(13)) moveFocus(0, 1); if (hit(14)) moveFocus(-1, 0); if (hit(15)) moveFocus(1, 0); prev = b; } raf = requestAnimationFrame(pad); };
    raf = requestAnimationFrame(pad); return () => { window.removeEventListener('keydown', key); cancelAnimationFrame(raf); };
  }, []);
}
