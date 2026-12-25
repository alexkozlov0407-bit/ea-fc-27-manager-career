// Title picture: a floodlit ground at dusk, seen from pitch level, with the ball running loose off the penalty arc.
const W = 1600, H = 900, FAR = 470, XC = 900, K = 5.5;
/** Ground position (u across 0-1, v depth 0 near - 1 far) to screen. */
const at = (u: number, v: number): [number, number] => { const e = 1 / (1 + K), q = (1 / (1 + K * v) - e) / (1 - e), y = FAR + (H + 60 - FAR) * q; return [XC + (u - 0.5) * (900 + q * 3100), y]; };
const poly = (pts: [number, number][]) => 'M' + pts.map(([u, v]) => at(u, v).map((n) => n.toFixed(1)).join(' ')).join('L');
const band = (a: number, b: number) => poly([[-0.4, a], [1.4, a], [1.4, b], [-0.4, b]]) + 'Z';
/** A chalk line with real width on the ground. */
const line = (u1: number, v1: number, u2: number, v2: number, w = 0.0032) => (Math.abs(v2 - v1) > Math.abs(u2 - u1) ? poly([[u1 - w, v1], [u1 + w, v1], [u2 + w, v2], [u2 - w, v2]]) : poly([[u1, v1 - w * 1.4], [u2, v2 - w * 1.4], [u2, v2 + w * 1.4], [u1, v1 + w * 1.4]])) + 'Z';
const ring = (cu: number, cv: number, r: number, a0: number, a1: number, w = 0.0035) => { const o: [number, number][] = [], i: [number, number][] = []; for (let k = 0; k <= 40; k++) { const t = a0 + ((a1 - a0) * k) / 40, c = Math.cos(t), n = Math.sin(t) * 1.25; o.push([cu + c * (r + w), cv + n * (r + w)]); i.unshift([cu + c * (r - w), cv + n * (r - w)]); } return poly([...o, ...i]) + 'Z'; };
const PYLON = [[212, 96, 1.15], [1500, 60, 1.3], [640, 236, 0.62], [1196, 232, 0.62]];
const crowd = Array.from({ length: 560 }, (_, i) => { const row = i % 8, x = 330 + ((i * 97.31) % 1180), y = 372 + row * 11 + ((i * 13) % 5); return [x, y, ['#e9e2d2', '#c65b44', '#5d7f9c', '#2c3a35', '#d9b45c', '#8b9a90'][(i * 7) % 6]] as const; });
export function Ground({ className }: { className?: string }) {
  const [bx, by] = at(0.4, 0.105);
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className={className} aria-hidden>
    <defs>
      <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2a3a" /><stop offset=".55" stopColor="#5a5470" /><stop offset=".82" stopColor="#c97362" /><stop offset="1" stopColor="#f3b27a" /></linearGradient>
      <linearGradient id="g-turf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5e9a55" /><stop offset=".4" stopColor="#3c7a44" /><stop offset="1" stopColor="#1d4a30" /></linearGradient>
      <linearGradient id="g-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#27343a" /><stop offset="1" stopColor="#151d20" /></linearGradient>
      <radialGradient id="g-lamp"><stop offset="0" stopColor="#fffbe6" stopOpacity=".95" /><stop offset=".18" stopColor="#fff3c4" stopOpacity=".5" /><stop offset="1" stopColor="#ffe6a8" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-pool" cx=".5" cy=".5"><stop offset="0" stopColor="#f4ffd6" stopOpacity=".34" /><stop offset="1" stopColor="#f4ffd6" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-ball" cx=".36" cy=".26" r=".8"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#e6e8de" /><stop offset="1" stopColor="#8b9a8d" /></radialGradient>
      <linearGradient id="g-shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#0e1411" stopOpacity=".78" /><stop offset=".5" stopColor="#0e1411" stopOpacity=".12" /><stop offset="1" stopColor="#0e1411" stopOpacity="0" /></linearGradient>
      <clipPath id="g-bc"><circle cx={bx} cy={by - 46} r="50" /></clipPath>
    </defs>
    <rect width={W} height="500" fill="url(#g-sky)" />
    <path d="M0 214Q240 178 430 206T900 190T1330 214T1600 184V232Q1380 250 1120 228T640 240T0 262Z" fill="#e0866b" opacity=".34" /><path d="M260 300Q560 268 820 292T1600 280V310Q1200 326 900 312T260 324Z" fill="#ffd0a0" opacity=".4" />
    {/* town on the hill */}
    <path d="M0 420V352L60 340L96 350V322H128V348L190 330L230 344V300L244 282L258 300V346L330 338L380 352L440 336L520 354V420ZM1180 420V350L1250 336L1300 348V318H1326V344L1400 330L1470 350L1540 334L1600 346V420Z" fill="#3b3a4e" /><path d="M244 262V284" stroke="#3b3a4e" strokeWidth="3" />
    {[[70, 362], [104, 334], [112, 356], [206, 352], [240, 322], [306, 358], [402, 360], [1262, 352], [1310, 332], [1418, 346], [1500, 354], [1560, 350]].map(([x, y]) => <rect key={x} x={x} y={y} width="5" height="7" fill="#ffd98f" />)}
    {/* pylons */}
    {PYLON.map(([x, y, k], i) => <g key={i}><path d={`M${x - 15 * k} 474L${x - 5 * k} ${y + 40 * k}H${x + 5 * k}L${x + 15 * k} 474H${x + 11 * k}L${x} ${y + 120 * k}L${x - 11 * k} 474Z`} fill="#1d2529" />{[0.25, 0.45, 0.65, 0.85].map((t) => { const yy = y + 40 * k + (434 - y - 40 * k) * t, ww = (5 + 10 * t) * k; return <path key={t} d={`M${x - ww} ${yy}L${x + ww} ${yy + 24 * k}M${x + ww} ${yy}L${x - ww} ${yy + 24 * k}`} stroke="#1d2529" strokeWidth={2 * k} />; })}
      <rect x={x - 52 * k} y={y - 8 * k} width={104 * k} height={54 * k} rx="3" fill="#20292d" />{Array.from({ length: 15 }, (_, j) => <circle key={j} cx={x - 40 * k + (j % 5) * 20 * k} cy={y + 3 * k + Math.floor(j / 5) * 16 * k} r={6.4 * k} fill="#fffbe2" />)}<circle cx={x} cy={y + 18 * k} r={230 * k} fill="url(#g-lamp)" /></g>)}
    {/* main stand */}
    <path d="M300 470V356H1530V470Z" fill="#1a2422" />{crowd.map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="4.200" fill={c} />)}
    <path d="M300 372H1530V356H300Z" fill="#0f1614" opacity=".6" />{[420, 580, 740, 900, 1060, 1220, 1380].map((x) => <rect key={x} x={x} y="336" width="6" height="128" fill="#111917" />)}
    <path d="M262 350L322 300H1512L1568 350Z" fill="url(#g-roof)" /><path d="M262 350H1568V358H262Z" fill="#f0f4ec" opacity=".85" /><path d="M860 300L900 270L940 300Z" fill="#1d272a" /><circle cx="900" cy="289" r="6" fill="#ffe9ad" />
    {/* little end with hoardings */}
    <path d="M0 470V396L240 376V470Z" fill="#1b2623" /><path d="M0 396L250 374V384L0 408Z" fill="#2b3a35" />
    <path d="M0 452H1600V480H0Z" fill="#0f1713" />{['#c65b44', '#e9e2d2', '#2c5a78', '#d9b45c', '#e9e2d2', '#7a3042', '#3d7a58', '#e9e2d2', '#c65b44', '#2c5a78'].map((c, i) => <rect key={i} x={i * 160 + 4} y="455" width="152" height="19" fill={c} opacity=".85" />)}
    {/* pitch */}
    <rect y="474" width={W} height={H - 474} fill="url(#g-turf)" />{[0, 2, 4, 6, 8, 10, 12].map((i) => <path key={i} d={band(i / 14, (i + 1) / 14)} fill="#0c3a22" opacity=".2" />)}
    <ellipse cx="980" cy="610" rx="640" ry="130" fill="url(#g-pool)" /><ellipse cx="560" cy="790" rx="600" ry="150" fill="url(#g-pool)" />
    <g fill="#f4f7ee">{[line(-0.02, 0.98, 1.02, 0.98), line(0, 0, 0, 0.98), line(1, 0, 1, 0.98), line(0.24, 0.98, 0.24, 0.7), line(0.76, 0.98, 0.76, 0.7), line(0.24, 0.7, 0.76, 0.7), line(0.38, 0.98, 0.38, 0.87), line(0.62, 0.98, 0.62, 0.87), line(0.38, 0.87, 0.62, 0.87), ring(0.5, 0.77, 0.115, Math.PI * 1.2, Math.PI * 1.8), line(-0.3, 0.2, 1.3, 0.2), ring(0.5, 0.2, 0.15, 0, Math.PI * 2)].map((d, i) => <path key={i} d={d} opacity={i > 9 ? 0.92 : 0.8} />)}</g>
    {/* goal */}
    {(() => { const [l, y] = at(0.445, 0.98), [r] = at(0.555, 0.98), h = 46; return <g><path d={`M${l} ${y}V${y - h}H${r}V${y}`} fill="#ffffff22" stroke="#fff" strokeWidth="4" />{[1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={`M${l + ((r - l) * i) / 8} ${y - h}V${y}`} stroke="#fff" strokeOpacity=".28" />)}{[1, 2, 3].map((i) => <path key={i} d={`M${l} ${y - (h * i) / 4}H${r}`} stroke="#fff" strokeOpacity=".28" />)}</g>; })()}
    {/* players chasing */}
    {[[0.5, 0.42, '#e9e2d2', '#1c2b26', 1], [0.585, 0.36, '#c94f3d', '#f0f4ec', -1], [0.7, 0.55, '#e9e2d2', '#1c2b26', -1], [0.36, 0.6, '#c94f3d', '#f0f4ec', 1], [0.52, 0.9, '#e0b63e', '#222', 1]].map(([u, v, sh, st, dir], i) => { const [x, y] = at(u as number, v as number), k = (y - FAR + 26) / 74; return <g key={i} transform={`translate(${x} ${y}) scale(${k * (dir as number)} ${k})`}><ellipse cx="14" cy="1" rx="34" ry="5" fill="#0a2417" opacity=".5" /><path d="M-4 -34L-16 -16L-26 -4L-22 0L-8 -12L4 -30ZM4 -34L16 -20L10 -2H17L25 -21L12 -38Z" fill="#c68f69" /><path d="M-9 -44H11L14 -30L4 -26L0 -30L-8 -24Z" fill={st as string} /><path d="M-9 -70Q2 -76 12 -70L13 -43H-9Z" fill={sh as string} /><path d="M-9 -69L-22 -54L-15 -44L-11 -48L-14 -54L-6 -60ZM11 -69L25 -62L28 -50L23 -48L19 -57L10 -60Z" fill="#c68f69" /><circle cx="4" cy="-80" r="8.500" fill="#c68f69" /><path d="M-5 -82Q-3 -91 6 -90Q13 -88 12 -81Q4 -86 -5 -82Z" fill="#241a14" /></g>; })}
    {/* the second ball */}
    <ellipse cx={bx + 34} cy={by + 4} rx="78" ry="13" fill="#07190f" opacity=".6" />
    <g><circle cx={bx} cy={by - 46} r="50" fill="url(#g-ball)" /><g clipPath="url(#g-bc)" fill="#1b2a24"><path d={`M${bx - 6} ${by - 66}l21 -4l12 18l-13 17l-21 -5z`} /><path d={`M${bx - 52} ${by - 74}l16 -12l12 16l-10 19l-20 1zM${bx + 34} ${by - 92}l22 14l-4 24l-14 -6l-6 -18zM${bx - 24} ${by - 14}l18 -8l17 11l-6 18h-26zM${bx + 34} ${by - 30}l22 -6v30l-20 -4z`} /><path d={`M${bx + 15} ${by - 70}L${bx + 34} ${by - 84}M${bx + 27} ${by - 52}L${bx + 38} ${by - 48}M${bx - 6} ${by - 66}L${bx - 25} ${by - 70}M${bx - 7} ${by - 40}L${bx - 8} ${by - 22}M${bx + 14} ${by - 35}L${bx + 34} ${by - 28}`} stroke="#1b2a24" strokeWidth="2.500" /></g></g>
    <rect width={W} height={H} fill="url(#g-shade)" />
  </svg>;
}
