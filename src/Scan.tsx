import { clockLabel } from './format'

// Thermal-camera ramp. Lightness rises with temperature, so it reads as one ordered scale, not a rainbow.
const RAMP = ['#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4']
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function heat(t: number) {
  const f = Math.min(1, Math.max(0, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(f))
  const a = rgb(RAMP[i]), b = rgb(RAMP[i + 1])
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * (f - i))).join(' ')})`
}
const X0 = 56, X1 = 508, T = 34, B = 212, R = 15

// Outside air over the planning day, drawn like a thermal camera. The reticle follows the playhead.
export function Scan({ tempC, clock, place, hour }: { tempC: number[]; clock: number[]; place: string; hour: number }) {
  const lo = Math.min(...tempC), hi = Math.max(...tempC), peak = tempC.indexOf(hi)
  const x = (h: number) => X0 + ((h + 0.5) * (X1 - X0)) / 24, y = (t: number) => B - 8 - ((t - lo) / (hi - lo || 1)) * (B - T - 16)
  const pts = tempC.map((t, h) => [x(h), y(t)])
  // Catmull-Rom through the hourly points, as cubic Béziers.
  const segs = pts.slice(1).map(([px, py], k) => {
    const p0 = pts[k - 1] ?? pts[k], p1 = pts[k], p3 = pts[k + 2] ?? [px, py]
    return `C${p1[0] + (px - p0[0]) / 6},${p1[1] + (py - p0[1]) / 6} ${px - (p3[0] - p1[0]) / 6},${py - (p3[1] - p1[1]) / 6} ${px},${py}`
  }).join('')
  const curve = `M${pts[0][0]},${pts[0][1]}${segs}`, area = `M${X0},${B}V${pts[0][1]}H${pts[0][0]}${segs}H${X1}V${B}Z`
  const [cx, cy] = pts[hour], f1 = (v: number) => v.toFixed(1)
  return (
    <figure className="scan">
      <div className="hud" aria-hidden="true"><span><i className="rec" />Thermal · outside air</span><span>Max {f1(hi)} °C · {clockLabel(clock[peak])}</span></div>
      <svg viewBox="0 0 520 240" role="img" aria-label={`Outside temperature from ${clockLabel(clock[0])} to ${clockLabel(clock[0])}: low ${f1(lo)} °C, high ${f1(hi)} °C at ${clockLabel(clock[peak])}.`}>
        <defs>
          <linearGradient id="scan-heat" gradientUnits="userSpaceOnUse" x1={X0} x2={X1} y1="0" y2="0">
            {tempC.map((t, h) => <stop key={h} offset={(h + 0.5) / 24} stopColor={heat((t - lo) / (hi - lo || 1))} />)}
          </linearGradient>
          <linearGradient id="scan-scale" x1="0" x2="0" y1="1" y2="0">{RAMP.map((c, i) => <stop key={c} offset={i / (RAMP.length - 1)} stopColor={c} />)}</linearGradient>
          <linearGradient id="scan-v" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#3a3a3a" /></linearGradient>
          <mask id="scan-fade"><rect x={X0} y={T - 20} width={X1 - X0} height={B - T + 20} fill="url(#scan-v)" /></mask>
          <filter id="scan-glow" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="10" /></filter>
        </defs>
        {[0, 1, 2, 3].map((k) => <line key={k} className="grid" x1={X0} x2={X1} y1={T + 8 + (k * (B - T - 16)) / 3} y2={T + 8 + (k * (B - T - 16)) / 3} />)}
        <path d={area} fill="url(#scan-heat)" filter="url(#scan-glow)" opacity="0.55" />
        <path d={area} fill="url(#scan-heat)" mask="url(#scan-fade)" />
        <path className="curve" d={curve} />
        <rect x="18" y={T + 8} width="8" height={B - T - 16} rx="2" fill="url(#scan-scale)" />
        <text x="22" y={T - 14} textAnchor="middle">°C</text>
        <text x="22" y={T + 1} textAnchor="middle">{f1(hi)}</text>
        <text x="22" y={B + 7} textAnchor="middle">{f1(lo)}</text>
        {clock.map((c, h) => h % 6 === 0 && <text key={h} x={x(h)} y="234" textAnchor="middle">{clockLabel(c)}</text>)}
        <g className="ret" style={{ transform: `translate(${cx}px, ${cy}px)` }}>
          <line x1="0" x2="0" y1={R + 4} y2={B - cy} className="drop" />
          <path d={[-1, 1].flatMap((sx) => [-1, 1].map((sy) => `M${sx * R},${sy * (R - 6)}V${sy * R}H${sx * (R - 6)}`)).join('')} />
          <path d="M-4,0H4M0,-4V4" />
          <text y={-R - 12} textAnchor="middle">{f1(tempC[hour])}°C</text>
          <path className="tri" d={`M-4,${-R - 8}H4L0,${-R - 3}Z`} />
        </g>
        <path className="tri mark" style={{ transform: `translateY(${cy}px)` }} d="M30,0l7,-5v10z" />
      </svg>
      <div className="hud" aria-hidden="true"><span>Scn {place}</span><span>Tgt {clockLabel(clock[hour])}</span></div>
    </figure>
  )
}
