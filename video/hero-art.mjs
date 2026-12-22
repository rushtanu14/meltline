// Renders the hero's background art: an original thermal "satellite" view of a river city on a record heat day. node video/hero-art.mjs
// Everything is drawn from seeded noise, so re-running gives the same image. Writes src/assets/hero-thermal.jpg.
import fs from 'node:fs'; import { chromium } from './tools/deps.mjs'
const OUT = new URL('../src/assets/', import.meta.url).pathname, W = 2400, H = 1350
fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: W, height: H } })
await p.setContent(`<body style="margin:0;background:#070B12"><canvas id="c" width="${W}" height="${H}" style="display:block"></canvas></body>`)
await p.evaluate(([W, H]) => {
  const g = document.getElementById('c').getContext('2d')
  let seed = 20220906; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const L = 128, lat = Float32Array.from({ length: L * L }, rnd), sm = (t) => t * t * (3 - 2 * t)
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi), at = (i, j) => lat[((yi + j) & (L - 1)) * L + ((xi + i) & (L - 1))]
    const a = at(0, 0) + (at(1, 0) - at(0, 0)) * u, c = at(0, 1) + (at(1, 1) - at(0, 1)) * u; return a + (c - a) * v
  }
  const fbm = (x, y) => { let t = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { t += a * vn(x * f, y * f); a *= 0.5; f *= 2.03 } return t }
  // Two rivers meeting, like the Sacramento and the American. Points are fractions of the frame.
  // Catmull-Rom through the control points, so the rivers meander instead of bending at corners.
  const smooth = (r) => r.slice(0, -1).flatMap((q, i) => { const a = r[i - 1] ?? q, c = r[i + 1], d = r[i + 2] ?? c
    return Array.from({ length: 24 }, (_, k) => { const t = k / 24, t2 = t * t, t3 = t2 * t; return [0, 1].map((j) => 0.5 * (2 * q[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * q[j] + 4 * c[j] - d[j]) * t2 + (3 * q[j] - a[j] - 3 * c[j] + d[j]) * t3)) }) }).concat([r.at(-1)])
  const RIVERS = [[[0.35, -0.05], [0.4, 0.12], [0.33, 0.27], [0.37, 0.42], [0.44, 0.58], [0.37, 0.74], [0.41, 0.9], [0.47, 1.06]], [[1.06, 0.24], [0.93, 0.33], [0.8, 0.3], [0.67, 0.42], [0.55, 0.45], [0.4, 0.5]]].map((r) => smooth(r.map(([x, y]) => [x * W, y * H])))
  const segD = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - t * dx, y - ay - t * dy) }
  const riverD = (x, y) => Math.min(...RIVERS.flatMap((r) => r.slice(1).map((q, i) => segD(x, y, r[i], q))))
  const BLOBS = [[0.74, 0.38, 0.24, 0.55], [0.92, 0.72, 0.2, 0.5], [0.6, 0.8, 0.22, 0.38], [0.22, 0.72, 0.18, 0.22], [0.86, 0.1, 0.16, 0.32], [0.6, 0.2, 0.14, 0.28]]
  const heat = (x, y) => {
    let t = 0.62 * fbm(x / 300, y / 300) - 0.1
    for (const [cx, cy, r, a] of BLOBS) t += a * Math.exp(-((x / W - cx) ** 2 + ((y / H - cy) * 0.6) ** 2) / (r * r))
    t -= 0.4 * Math.exp(-((riverD(x, y) / 120) ** 2))
    return Math.max(0, Math.min(1, t * (0.62 + 0.38 * sm(x / W))))
  }
  const STOPS = [[0, [7, 11, 18]], [0.22, [12, 24, 46]], [0.42, [52, 28, 88]], [0.58, [128, 38, 78]], [0.72, [214, 84, 34]], [0.86, [245, 158, 11]], [1, [253, 230, 138]]]
  const pal = (t) => { t = Math.max(0, Math.min(1, t)); let i = 1; while (STOPS[i][0] < t) i++; const [a, ca] = STOPS[i - 1], [z, cz] = STOPS[i], k = (t - a) / (z - a); return ca.map((c, j) => Math.round(c + (cz[j] - c) * k)) }
  const rgba = (t, a) => `rgb(${pal(t).join(' ')} / ${a})`

  // 1. Ground glow: the heat field, soft and dim.
  const S = 5, gw = Math.ceil(W / S) + 1, gh = Math.ceil(H / S) + 1, F = new Float32Array(gw * gh)
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) F[j * gw + i] = heat(i * S, j * S)
  const glow = new ImageData(gw, gh)
  F.forEach((t, k) => { const [r, gg, bb] = pal(t * 0.62); glow.data.set([r, gg, bb, 255], k * 4) })
  const cv = new OffscreenCanvas(gw, gh); cv.getContext('2d').putImageData(glow, 0, 0)
  g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, W, H)

  // 2. City blocks on a street grid turned 14°: buildings glow by heat, parks stay cool.
  const ang = (-14 * Math.PI) / 180, cos = Math.cos(ang), sin = Math.sin(ang), toWorld = (u, v) => [W / 2 + u * cos - v * sin, H / 2 + u * sin + v * cos]
  const B = 40, ST = 6, R = Math.hypot(W, H) / 2 + B
  const quad = (u, v, w, h) => { g.beginPath(); [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].forEach(([a, c], i) => g[i ? 'lineTo' : 'moveTo'](...toWorld(a, c))); g.closePath() }
  for (let v = -R; v < R; v += B) for (let u = -R; u < R; u += B) {
    const [x, y] = toWorld(u + B / 2, v + B / 2); if (x < -B || y < -B || x > W + B || y > H + B) continue
    const major = Math.round(u / B) % 9 === 0 || Math.round(v / B) % 8 === 0, inset = major ? ST * 1.6 : ST / 2
    if (riverD(x, y) < 50) continue
    const t = heat(x, y), bw = B - 2 * inset
    if (fbm(x / 200 + 40, y / 200) < 0.34) { quad(u + inset, v + inset, bw, bw); g.fillStyle = `rgb(8 46 56 / ${0.32 + 0.2 * rnd()})`; g.fill(); continue }
    // Lots: split the block a few times at random, so footprints range from houses to warehouses.
    let parts = [[0, 0, 1, 1]]
    for (let n = rnd() < 0.2 ? 0 : 1 + Math.floor(rnd() * 3); n > 0; n--) parts = parts.flatMap(([a, c, w, h]) => {
      const k = 0.3 + 0.4 * rnd(); return w > h ? [[a, c, w * k, h], [a + w * k, c, w * (1 - k), h]] : [[a, c, w, h * k], [a, c + h * k, w, h * (1 - k)]] })
    for (const [a, c, w, h] of parts) {
      if (rnd() < 0.12) continue // empty lots
      quad(u + inset + a * bw + 1, v + inset + c * bw + 1, w * bw - 2, h * bw - 2)
      const tt = t * 0.9 + (rnd() - 0.5) * 0.24; g.fillStyle = rgba(tt, 0.36 + 0.42 * t); g.fill()
      if (tt > 0.7 && rnd() < 0.35) { g.strokeStyle = rgba(Math.min(1, tt + 0.15), 0.35); g.lineWidth = 1; g.stroke() } // hot rooftops
    }
  }
  // Highways hold heat: thin amber lines along the major streets.
  g.lineCap = 'round'
  for (let k = -12; k <= 12; k++) for (const along of [0, 1]) {
    if (along ? k % 6 : k % 7) continue
    const o = k * B, [x0, y0] = along ? toWorld(-R, o) : toWorld(o, -R), [x1, y1] = along ? toWorld(R, o) : toWorld(o, R)
    g.strokeStyle = 'rgb(245 158 11 / 0.10)'; g.lineWidth = 7; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
    g.strokeStyle = 'rgb(253 230 138 / 0.14)'; g.lineWidth = 1; g.stroke()
  }

  // 3. Rivers: dark cool water with a cyan edge glow.
  const path = (r) => { g.beginPath(); g.moveTo(...r[0]); for (let i = 1; i < r.length - 1; i++) g.quadraticCurveTo(...r[i], (r[i][0] + r[i + 1][0]) / 2, (r[i][1] + r[i + 1][1]) / 2); g.lineTo(...r.at(-1)) }
  RIVERS.forEach((r, i) => {
    path(r); g.lineJoin = 'round'
    g.shadowColor = 'rgb(34 211 238 / 0.45)'; g.shadowBlur = 36; g.strokeStyle = '#06161F'; g.lineWidth = i ? 30 : 44; g.stroke(); g.shadowBlur = 0
    // width varies along the bank
    g.fillStyle = '#06161F'; r.forEach(([x, y], k) => { if (k % 3) return; g.beginPath(); g.arc(x, y, (i ? 15 : 22) * (0.75 + 0.6 * vn(k / 9, i * 7)), 0, 7); g.fill() })
    path(r); g.strokeStyle = 'rgb(34 211 238 / 0.09)'; g.lineWidth = i ? 12 : 18; g.stroke()
  })

  // 4. Isotherms: marching squares over the heat field.
  for (const [lv, col] of [[0.38, 'rgb(34 211 238 / 0.16)'], [0.52, 'rgb(148 163 184 / 0.12)'], [0.66, 'rgb(245 158 11 / 0.24)'], [0.8, 'rgb(245 158 11 / 0.36)'], [0.9, 'rgb(253 230 138 / 0.4)']]) {
    g.strokeStyle = col; g.lineWidth = lv > 0.75 ? 1.4 : 1; g.beginPath()
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      const a = F[j * gw + i], bq = F[j * gw + i + 1], c = F[(j + 1) * gw + i + 1], d = F[(j + 1) * gw + i]
      const pts = [], e = (p, q, x0, y0, x1, y1) => { if ((p < lv) !== (q < lv)) { const k = (lv - p) / (q - p); pts.push([(x0 + (x1 - x0) * k) * S, (y0 + (y1 - y0) * k) * S]) } }
      e(a, bq, i, j, i + 1, j); e(bq, c, i + 1, j, i + 1, j + 1); e(d, c, i, j + 1, i + 1, j + 1); e(a, d, i, j, i, j + 1)
      for (let k = 0; k + 1 < pts.length; k += 2) { g.moveTo(...pts[k]); g.lineTo(...pts[k + 1]) }
    }
    g.stroke()
  }

  // 5. Survey marks: a reticle on the hottest point and faint edge ticks.
  let hot = 0; F.forEach((t, k) => { if (t > F[hot]) hot = k })
  const hx = (hot % gw) * S, hy = Math.floor(hot / gw) * S
  g.strokeStyle = 'rgb(253 230 138 / 0.55)'; g.lineWidth = 1.2; g.beginPath(); g.arc(hx, hy, 22, 0, 7); g.stroke()
  g.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(hx + dx * 30, hy + dy * 30); g.lineTo(hx + dx * 48, hy + dy * 48) } g.stroke()
  g.font = '500 15px Menlo, monospace'; g.fillStyle = 'rgb(253 230 138 / 0.7)'; g.fillText('47.0 °C', hx + 56, hy - 8)
  g.fillStyle = 'rgb(148 163 184 / 0.45)'; g.fillText('38.58 N  121.49 W', hx + 56, hy + 14)
  g.strokeStyle = 'rgb(148 163 184 / 0.2)'; g.beginPath()
  for (let x = 0; x < W; x += 60) { g.moveTo(x, 0); g.lineTo(x, x % 300 ? 8 : 18); g.moveTo(x, H); g.lineTo(x, H - (x % 300 ? 8 : 18)) }
  for (let y = 0; y < H; y += 60) { g.moveTo(0, y); g.lineTo(y % 300 ? 8 : 18, y); g.moveTo(W, y); g.lineTo(W - (y % 300 ? 8 : 18), y) }
  g.stroke()

  // 6. Vignette and a little grain.
  const vg = g.createRadialGradient(W * 0.62, H * 0.45, H * 0.2, W * 0.55, H * 0.5, W * 0.72)
  vg.addColorStop(0, 'rgb(7 11 18 / 0)'); vg.addColorStop(1, 'rgb(7 11 18 / 0.75)'); g.fillStyle = vg; g.fillRect(0, 0, W, H)
  const img = g.getImageData(0, 0, W, H), px = img.data
  for (let k = 0; k < px.length; k += 4) { const n = (rnd() - 0.5) * 7; px[k] += n; px[k + 1] += n; px[k + 2] += n }
  g.putImageData(img, 0, 0)
}, [W, H])
await p.locator('#c').screenshot({ path: OUT + 'hero-thermal.jpg', type: 'jpeg', quality: 78 })
await b.close()
console.log('wrote src/assets/hero-thermal.jpg', (fs.statSync(OUT + 'hero-thermal.jpg').size / 1024).toFixed(0), 'KB')
