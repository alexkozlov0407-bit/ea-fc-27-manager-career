// Procedural artwork: crests, kits, portraits, flags. Everything is drawn from seeds and club colours.
import { useId } from 'react';
import type { Club, Kit, Player } from '../engine/types';
import { lum, nationByCode } from '../engine/world';
import { useStore } from '../store/game';

const mul = (n: number, k: number) => Math.abs(Math.imul(n ^ (n >>> 13), k)) >>> 3;
const SHIELDS = ['M8 6H92V54C92 78 70 92 50 98C30 92 8 78 8 54Z', 'M50 3L92 18V56C92 78 68 92 50 98C32 92 8 78 8 56V18Z', 'M50 3A47 47 0 1 1 49.9 3Z', 'M50 2L95 28V72L50 98L5 72V28Z', 'M10 8Q30 14 50 5Q70 14 90 8Q96 60 50 98Q4 60 10 8Z', 'M12 5H88L95 50L50 98L5 50Z'];
const EMBLEMS = [
  'M50 28L56 44H73L59 54L64 71L50 61L36 71L41 54L27 44H44Z', // star
  'M30 66V44L36 38V44H44V34H56V44H64V38L70 44V66H56V56A6 6 0 0 0 44 56V66Z', // keep
  'M28 56Q36 44 46 50L50 40L54 50Q64 44 72 56Q62 54 56 60L50 70L44 60Q38 54 28 56Z', // bird
  'M50 30C62 42 66 52 62 62A13 13 0 0 1 38 62C34 52 38 42 50 30Z', // drop / flame
  'M26 60Q32 50 38 60T50 60T62 60T74 60V66Q68 74 62 66T50 66T38 66T26 66ZM48 30H52V52H48ZM40 38H60V42H40Z', // anchor-ish mast and sea
  'M50 30L66 66H58L50 46L42 66H34Z', // peak
  'M50 32A17 17 0 1 0 50.1 32ZM50 40A9 9 0 1 1 49.9 40Z', // ring
  'M50 30Q66 36 66 50Q58 48 52 54V68H48V54Q42 48 34 50Q34 36 50 30Z', // tree
];
export function Crest({ club, size = 32, className }: { club: Pick<Club, 'colors' | 'crest' | 'code' | 'name'>; size?: number; className?: string }) {
  const id = useId(), [a, b] = club.colors, k = club.crest, d = SHIELDS[mul(k, 31) % SHIELDS.length], e = EMBLEMS[mul(k, 77) % EMBLEMS.length], f = mul(k, 131) % 5, near = Math.abs(lum(a) - lum(b)) < 0.18, on = near ? (lum(a) > 0.5 ? '#111' : '#fff') : b;
  return <svg viewBox="0 0 100 100" width={size} height={size} className={className} role="img" aria-label={club.name} style={{ flex: 'none' }}>
    <clipPath id={id}><path d={d} /></clipPath>
    <g clipPath={`url(#${id})`}><rect width="100" height="100" fill={a} />
      {f === 0 && <rect width="50" height="100" fill={on} opacity=".22" />}{f === 1 && <path d="M0 0H100V24H0Z" fill={on} />}{f === 2 && <path d="M0 100L100 0V30L30 100Z" fill={on} opacity=".3" />}{f === 3 && <path d="M22 0H34V100H22ZM66 0H78V100H66Z" fill={on} opacity=".35" />}{f === 4 && <path d="M0 76H100V100H0Z" fill={on} />}
      <path d={e} fill={on} transform={f === 1 ? 'translate(0 8)' : f === 4 ? 'translate(0 -8)' : undefined} /></g>
    <path d={d} fill="none" stroke={on} strokeWidth="5" /><path d={d} fill="none" stroke={lum(a) < 0.2 ? '#ffffff55' : '#00000055'} strokeWidth="1.5" />
  </svg>;
}
export function KitArt({ kit, size = 120, number, className }: { kit: Kit; size?: number; number?: number; className?: string }) {
  const id = useId(), { shirt, trim, shorts, socks, pattern: p } = kit, body = 'M34 12L12 24L20 46L30 41V92H90V41L100 46L108 24L86 12Q60 26 34 12Z';
  return <svg viewBox="0 0 120 170" width={size * 0.7} height={size} className={className} aria-hidden style={{ flex: 'none' }}>
    <clipPath id={id}><path d={body} /></clipPath>
    <path d="M32 94H88L92 128H64L60 108L56 128H28Z" fill={shorts} /><path d="M32 94H40L36 128H28Z" fill={trim} opacity=".7" /><path d="M34 138H50V166H34ZM70 138H86V166H70Z" fill={socks} /><path d="M34 138H50V143H34ZM70 138H86V143H70Z" fill={trim} />
    <g clipPath={`url(#${id})`}><rect width="120" height="100" fill={shirt} />
      {p === 'stripes' && [36, 56, 76].map((x) => <rect key={x} x={x} width="9" height="100" fill={trim} />)}{p === 'pinstripe' && [36, 46, 56, 66, 76, 86].map((x) => <rect key={x} x={x} width="2" height="100" fill={trim} />)}
      {p === 'hoops' && [28, 50, 72].map((y) => <rect key={y} y={y} width="120" height="11" fill={trim} />)}{p === 'halves' && <rect x="60" width="60" height="100" fill={trim} />}{p === 'sash' && <path d="M20 14L36 8L104 84L88 100Z" fill={trim} />}{p === 'sleeves' && <path d="M0 0H33V60H0ZM87 0H120V60H87Z" fill={trim} />}{p === 'band' && <rect y="42" width="120" height="17" fill={trim} />}
      <path d="M90 41V92H76Q86 66 90 41Z" fill="#000" opacity=".14" /></g>
    <path d="M44 15Q60 30 76 15" fill="none" stroke={trim} strokeWidth="4" />
    {number != null && <text x="60" y="76" textAnchor="middle" fontSize="34" fontWeight="800" fontFamily="var(--font-display)" fill={p === 'plain' || p === 'sleeves' ? trim : lum(shirt) > 0.5 ? '#111' : '#fff'} stroke={shirt} strokeWidth="5" paintOrder="stroke">{number}</text>}
  </svg>;
}
const SKIN = ['#f3d0b3', '#e8b98f', '#d39c6f', '#b27a4e', '#8a5a37', '#63402a'], HAIR = ['#1b1512', '#3a2718', '#6b4423', '#a9743a', '#d8b365', '#8c3b1b', '#2a2a2e'];
const TONE: Record<string, number[]> = { ENG: [0, 1, 0, 3, 5], ESP: [1, 1, 2, 0], GER: [0, 0, 1, 4], ITA: [1, 1, 0, 2], FRA: [0, 1, 4, 5, 3], POR: [1, 2, 2, 4], NED: [0, 0, 4, 5], BRA: [2, 3, 4, 5, 1], ARG: [1, 1, 2, 0], BEL: [0, 0, 1, 5], NGA: [5, 5, 4], SEN: [5, 5, 5], CRO: [0, 1], DEN: [0, 0, 1], JPN: [1, 1, 0], USA: [0, 1, 3, 5] };
/** Flat illustrated portrait. Shirt takes the player's club colours. */
export function Face({ player, size = 44, className, bg = true }: { player: Pick<Player, 'face' | 'nat' | 'clubId' | 'pos' | 'born'>; size?: number; className?: string; bg?: boolean }) {
  const club = useStore((g) => (player.clubId != null ? g.save?.clubs[player.clubId] : undefined)), id = useId(), f = player.face, t = TONE[player.nat] ?? [1], sk = SKIN[t[mul(f, 17) % t.length]], dark = SKIN.indexOf(sk) > 3, hr = HAIR[dark ? mul(f, 5) % 2 : mul(f, 5) % HAIR.length], st = mul(f, 41) % 8, beard = mul(f, 59) % 5, w = 20 + (mul(f, 23) % 5), jaw = mul(f, 67) % 3, kit = club?.kits[player.pos === 'GK' ? 2 : 0], shirt = kit?.shirt ?? '#53635a';
  const cx = 50, head = `M${cx - w} 40Q${cx - w} 18 50 18Q${cx + w} 18 ${cx + w} 40L${cx + w - 1} 52Q${cx + w - 4 - jaw} 70 50 ${73 + jaw}Q${cx - w + 4 + jaw} 70 ${cx - w + 1} 52Z`;
  return <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden style={{ flex: 'none', borderRadius: 5 }}>
    {bg && <rect width="100" height="100" fill="#2f3f36" />}<clipPath id={id}><path d={head} /></clipPath>
    <path d="M10 104Q12 82 38 78H62Q88 82 90 104Z" fill={shirt} />{kit?.pattern === 'stripes' && <path d="M30 80H38V104H30ZM62 80H70V104H62Z" fill={kit.trim} />}{kit?.pattern === 'halves' && <path d="M50 78H62Q88 82 90 104H50Z" fill={kit.trim} />}
    <path d="M40 62H60V79Q50 88 40 79Z" fill={sk} /><path d="M40 66H60V74Q50 80 40 70Z" fill="#000" opacity=".16" /><path d="M38 78Q50 91 62 78" fill="none" stroke={kit?.trim ?? '#ddd'} strokeWidth="4" />
    <ellipse cx={cx - w} cy="46" rx="4" ry="6" fill={sk} /><ellipse cx={cx + w} cy="46" rx="4" ry="6" fill={sk} />
    {st === 5 && <path d={`M${cx - w - 5} 62Q${cx - w - 9} 12 50 11Q${cx + w + 9} 12 ${cx + w + 5} 62Z`} fill={hr} />}
    <path d={head} fill={sk} /><g clipPath={`url(#${id})`}><path d="M58 10H90V90H56Q68 60 58 10Z" fill="#000" opacity=".1" />
      {beard === 1 && <path d="M20 56Q34 60 41 58Q50 54 59 58Q66 60 80 56V90H20Z" fill={hr} opacity=".9" />}{beard === 2 && <path d="M20 54H80V90H20Z" fill={hr} opacity=".28" />}
      {st === 0 && <path d="M20 10H80V34Q50 26 20 38Z" fill={hr} />}{st === 1 && <path d="M20 10H80V30Q66 34 50 28Q36 24 20 34Z" fill={hr} opacity=".85" />}{st === 2 && <path d="M20 8H80V40Q74 28 60 28Q40 30 31 40L20 46Z" fill={hr} />}{st === 6 && <path d="M20 10H80V25Q50 20 20 25Z" fill={hr} opacity=".5" />}{(st === 5 || st === 7) && <path d="M20 8H80V32Q50 20 20 32Z" fill={hr} />}</g>
    {st === 3 && <path d={`M${cx - w - 2} 38Q${cx - w - 4} 10 50 9Q${cx + w + 4} 10 ${cx + w + 2} 38Q${cx + w - 4} 27 50 27Q${cx - w + 4} 27 ${cx - w - 2} 38Z`} fill={hr} />}
    {st === 4 && [30, 38, 46, 54, 62, 70].map((x, i) => <circle key={x} cx={x} cy={i % 5 ? 20 : 27} r="7" fill={hr} />)}{st === 7 && <ellipse cx="50" cy="11" rx="8" ry="6" fill={hr} />}
    <path d="M38 41Q42 38 46 41M54 41Q58 38 62 41" stroke={hr} strokeWidth="2.6" fill="none" /><circle cx="42" cy="47" r="2.3" fill="#1a1512" /><circle cx="58" cy="47" r="2.3" fill="#1a1512" />
    <path d="M50 47L47 56H52" stroke="#000" strokeOpacity=".3" strokeWidth="2" fill="none" />{beard !== 1 && <path d={jaw ? 'M43 63Q50 67 57 63' : 'M44 63H56'} stroke="#5b2d22" strokeWidth="2.2" fill="none" />}{beard === 1 && <path d="M45 63H55" stroke="#c98a78" strokeWidth="2.5" />}
  </svg>;
}
export function Flag({ nat, size = 18 }: { nat: string; size?: number }) {
  const n = nationByCode(nat), [a, b, c] = n.flag, v = ['ITA', 'FRA', 'BEL', 'NGA', 'SEN', 'POR'].includes(nat);
  return <svg viewBox="0 0 24 16" width={size} height={(size * 2) / 3} role="img" aria-label={n.name} style={{ flex: 'none', borderRadius: 2 }}><title>{n.name}</title>
    {nat === 'ENG' ? <><rect width="24" height="16" fill="#fff" /><path d="M10 0H14V6H24V10H14V16H10V10H0V6H10Z" fill="#cf142b" /></> : nat === 'USA' ? <><rect width="24" height="16" fill="#fff" />{[0, 2.500, 5, 7.500, 10, 12.500, 15].map((y) => <rect key={y} y={y} width="24" height="1.250" fill="#b22234" />)}<rect width="11" height="8.700" fill="#3c3b6e" /></> : nat === 'JPN' ? <><rect width="24" height="16" fill="#fff" /><circle cx="12" cy="8" r="4.6" fill="#bc002d" /></> : nat === 'DEN' ? <><rect width="24" height="16" fill="#c8102e" /><path d="M7 0H10V6.500H24V9.500H10V16H7V9.500H0V6.500H7Z" fill="#fff" /></> : nat === 'BRA' ? <><rect width="24" height="16" fill={a} /><path d="M12 2L22 8L12 14L2 8Z" fill={b} /><circle cx="12" cy="8" r="3" fill={c} /></> :
      v ? <><rect width="8" height="16" fill={a} /><rect x="8" width="8" height="16" fill={b} /><rect x="16" width="8" height="16" fill={c} /></> : <><rect width="24" height="5.400" fill={a} /><rect y="5.300" width="24" height="5.400" fill={b} /><rect y="10.600" width="24" height="5.400" fill={c} /></>}</svg>;
}
