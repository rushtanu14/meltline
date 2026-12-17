import { clockLabel } from './format'
import { heatRamp } from './theme'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
// Colour at share t of the day's temperature range: neutral until the afternoon heat, then amber to crimson.
function heat(t: number) {
  const v = Math.min(1, Math.max(0, t)), k = Math.max(1, heatRamp.findIndex(([o]) => o >= v))
  const [o0, c0] = heatRamp[k - 1], [o1, c1] = heatRamp[k], a = rgb(c0), b = rgb(c1), f = (v - o0) / (o1 - o0 || 1)
  return `rgb(${a.map((x, j) => Math.round(x + (b[j] - x) * f)).join(' ')})`
}
const X0 = 56, X1 = 508, T = 34, B = 212, R = 13

// Outside air over the planning day as a telemetry trace. The reticle follows the playhead.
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
      <div className="hud" aria-hidden="true"><span><i className="dot" />Outside air · °C</span><span>Max <b>{f1(hi)} °C</b> · {clockLabel(clock[peak])}</span></div>
      <svg viewBox="0 0 520 240" role="img" aria-label={`Outside temperature from ${clockLabel(clock[0])} to ${clockLabel(clock[0])}: low ${f1(lo)} °C, high ${f1(hi)} °C at ${clockLabel(clock[peak])}.`}>
        <defs>
          <linearGradient id="scan-heat" gradientUnits="userSpaceOnUse" x1={X0} x2={X1} y1="0" y2="0">
            {tempC.map((t, h) => <stop key={h} offset={(h + 0.5) / 24} stopColor={heat((t - lo) / (hi - lo || 1))} />)}
          </linearGradient>
          <linearGradient id="scan-scale" x1="0" x2="0" y1="1" y2="0">{heatRamp.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>
          <linearGradient id="scan-v" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.32" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <mask id="scan-fade"><rect x={X0} y={T - 20} width={X1 - X0} height={B - T + 20} fill="url(#scan-v)" /></mask>
        </defs>
        {[0, 1, 2, 3].map((k) => <line key={k} className="grid" x1={X0} x2={X1} y1={T + 8 + (k * (B - T - 16)) / 3} y2={T + 8 + (k * (B - T - 16)) / 3} />)}
        {clock.map((_, h) => h % 3 === 0 && <line key={h} className="grid" x1={x(h)} x2={x(h)} y1={T + 8} y2={B} />)}
        <path d={area} fill="url(#scan-heat)" mask="url(#scan-fade)" />
        <path className="curve" d={curve} stroke="url(#scan-heat)" />
        <rect x="19" y={T + 8} width="6" height={B - T - 16} fill="url(#scan-scale)" />
        <text x="22" y={T + 1} textAnchor="middle">{f1(hi)}</text>
        <text x="22" y={B + 7} textAnchor="middle">{f1(lo)}</text>
        {clock.map((c, h) => h % 6 === 0 && <text key={h} x={x(h)} y="234" textAnchor="middle">{clockLabel(c)}</text>)}
        <g className="ret" style={{ transform: `translate(${cx}px, ${cy}px)` }}>
          <line x1="0" x2="0" y1={R + 4} y2={B - cy} className="drop" />
          <path d={[-1, 1].flatMap((sx) => [-1, 1].map((sy) => `M${sx * R},${sy * (R - 5)}V${sy * R}H${sx * (R - 5)}`)).join('')} />
          <path d="M-4,0H4M0,-4V4" />
          <text y={-R - 12} textAnchor="middle">{f1(tempC[hour])}°C</text>
          <path className="tri" d={`M-4,${-R - 8}H4L0,${-R - 3}Z`} />
        </g>
        <path className="tri mark" style={{ transform: `translateY(${cy}px)` }} d="M30,0l7,-5v10z" />
      </svg>
      <div className="hud" aria-hidden="true"><span>Site {place}</span><span>Hour <b>{clockLabel(clock[hour])}</b></span></div>
    </figure>
  )
}
