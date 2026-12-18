// Films the cinematic demo in the live app as timestamped screencast frames. node video/record.mjs [url]
// The camera, spotlight, title cards, captions and cursor are a recorder-only layer injected into this browser page. None of it ships in the app.
import fs from 'node:fs'; import { chromium } from 'playwright'; import { SCENES, OUT } from './script.mjs'
const SRC = new URL('../src/', import.meta.url).pathname
for (const f of fs.readdirSync(SRC).filter((f) => /\.(tsx?|css)$/.test(f))) if (fs.readFileSync(SRC + f, 'utf8').includes('rec-')) throw new Error(`recorder id leaked into src/${f}`)
const URL_ = process.argv[2] ?? 'https://rushtanu14.github.io/meltline/', len = JSON.parse(fs.readFileSync(OUT + 'voice.json'))
const FRAMES = OUT + 'frames/'; fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true })
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), now = () => Date.now() / 1000
// 1707x960 CSS px at 1.125x gives 1920x1080 frames; the flag makes the screencast send device pixels.
const b = await chromium.launch({ channel: 'chrome', args: ['--force-device-scale-factor=1.125'] })
const ctx = await b.newContext({ viewport: { width: 1707, height: 960 }, deviceScaleFactor: 1.125, reducedMotion: 'no-preference' })
const p = await ctx.newPage(); p.on('pageerror', (e) => { console.log('PAGE ERROR', e.message); process.exitCode = 1 })
// Hold the app's load-in animation until the cold open hands over to it.
await p.addInitScript(() => {
  const add = () => { const s = document.createElement('style'); s.id = 'rec-hold'; s.textContent = '#root *,#root *::before,#root *::after{animation-play-state:paused!important}'; document.documentElement.append(s) }
  if (document.documentElement) add(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); add() } }).observe(document, { childList: true })
})
await p.goto(URL_); await p.waitForSelector('.kpis'); await p.evaluate(() => document.fonts.ready)

await p.evaluate(() => {
  const E = 'cubic-bezier(.65,0,.35,1)', SOFT = 'cubic-bezier(.32,.72,0,1)', MONO = "'JetBrains Mono Variable',ui-monospace,Menlo,monospace"
  const css = document.createElement('style')
  css.textContent = `#rec-cam{position:relative;transform-origin:0 0}
#rec-spot{position:absolute;z-index:6;pointer-events:none;border-radius:30px;opacity:0;box-shadow:0 0 0 1px rgb(255 255 255/.22),0 0 60px 6px rgb(34 211 238/.14),0 0 90px 4000px rgb(5 8 13/.6);transition:left 1.5s ${E},top 1.5s ${E},width 1.5s ${E},height 1.5s ${E},opacity .9s ${E}}
#rec-layer{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;overflow:hidden;font-family:'Geist Variable',sans-serif;color:#E2E8F0}
#rec-layer *{pointer-events:none;box-sizing:border-box}
#rec-layer .k{margin:0;font:500 15px/1 ${MONO};letter-spacing:.3em;text-transform:uppercase;color:#94A3B8}
.rec-hot,.rec-cold{background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:rec-sweep 7s linear infinite}
.rec-hot{background-image:linear-gradient(100deg,#fcffa4,#fb9b06 22%,#ed6925 42%,#c0396a 60%,#fb9b06 80%,#fcffa4);filter:drop-shadow(0 0 46px rgb(237 105 37/.4))}
.rec-cold{background-image:linear-gradient(100deg,#fff,#22D3EE 25%,#06B6D4 45%,#cffafe 65%,#22D3EE 85%,#fff);filter:drop-shadow(0 0 46px rgb(6 182 212/.45))}
@keyframes rec-sweep{to{background-position:-220% 0}}
@keyframes rec-rise{from{opacity:0;transform:translateY(30px) scale(.97)}to{opacity:1;transform:none}}
@keyframes rec-in{from{opacity:0;transform:translateY(26px);filter:blur(12px)}to{opacity:1;transform:none;filter:none}}
#rec-open{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:radial-gradient(55% 50% at 50% 50%,rgb(237 105 37/.2),transparent 70%),#070A10;transition:opacity 1.6s ${E}}
#rec-open>*{opacity:0}#rec-open.go>*{animation:rec-in 1.8s ${SOFT} both}#rec-open.go>b{animation:rec-rise 1.8s ${SOFT} .25s both,rec-sweep 7s linear infinite}
#rec-open b{font-size:250px;line-height:.9;font-weight:750;font-stretch:125%;letter-spacing:-.045em}
#rec-open .s{margin:0;font-size:32px;font-weight:500;opacity:0!important;transform:translateY(14px);transition:opacity 1.2s ${SOFT},transform 1.2s ${SOFT}}
#rec-open.more .s{opacity:1!important;transform:none}
#rec-card{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:radial-gradient(60% 60% at 50% 50%,rgb(7 10 16/.5),rgb(7 10 16/.82));backdrop-filter:blur(18px);opacity:0;transition:opacity .6s ${E}}
#rec-card.on{opacity:1}
#rec-card .n{font:500 16px/1 ${MONO};letter-spacing:.32em;color:#22D3EE}
#rec-card b{font-size:92px;font-weight:700;font-stretch:122%;letter-spacing:-.03em;line-height:1;transform:translateY(18px) scale(.98);transition:transform 1.4s ${SOFT}}
#rec-card.on b{transform:none}
#rec-card i{display:block;width:0;height:2px;background:linear-gradient(90deg,transparent,#06B6D4,transparent);box-shadow:0 0 18px #06B6D4;transition:width 1.4s ${SOFT}}
#rec-card.on i{width:420px}
#rec-end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:radial-gradient(55% 50% at 50% 46%,rgb(6 182 212/.16),transparent 70%),rgb(7 10 16/.84);backdrop-filter:blur(22px);opacity:0;transition:opacity 1.6s ${E}}
#rec-end.on{opacity:1}#rec-end.on>*{animation:rec-in 1.8s ${SOFT} both}#rec-end.on>b{animation:rec-rise 1.8s ${SOFT} .2s both,rec-sweep 7s linear infinite}#rec-end.on>span{animation-delay:.45s}#rec-end.on>em{animation-delay:.7s}
#rec-end b{font-size:170px;font-weight:750;font-stretch:125%;letter-spacing:-.05em;line-height:.95}
#rec-end span{font:500 30px/1 ${MONO};color:#22D3EE}
#rec-end em{font-style:normal;font-size:21px;color:#94A3B8}
#rec-ring{position:absolute;border-radius:16px;box-shadow:0 0 0 1.5px rgb(34 211 238/.85),0 0 44px rgb(6 182 212/.45);opacity:0;transition:all .9s ${E}}
#rec-capwrap{position:absolute;left:0;right:0;bottom:0;height:210px;display:flex;align-items:flex-end;justify-content:center;padding:0 150px 60px;background:linear-gradient(180deg,transparent,rgb(4 3 9/.55) 42%,rgb(4 3 9/.88))}
#rec-cap{max-width:1300px;text-align:center;font-size:31px;line-height:1.3;font-weight:500;text-shadow:0 2px 18px rgb(0 0 0/.75);transition:opacity .2s}
#rec-chap{position:absolute;left:30px;bottom:16px;display:flex;align-items:center;gap:10px;font:500 12.5px/1 ${MONO};letter-spacing:.18em;text-transform:uppercase;color:#94A3B8}
#rec-chap::before{content:'';width:7px;height:7px;border-radius:50%;background:#ff4b3e;box-shadow:0 0 8px #ff4b3e}
#rec-prog{position:absolute;left:0;bottom:0;height:3px;width:0;background:linear-gradient(90deg,#06B6D4,#22D3EE);box-shadow:0 0 14px #06B6D4;transition:width 1.4s ${E}}
#rec-cursor{position:absolute;left:0;top:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;background:rgb(255 255 255/.94);box-shadow:0 0 0 6px rgb(255 255 255/.14),0 0 26px rgb(34 211 238/.8);opacity:0;transform:translate(1100px,560px)}
.rec-ripple{position:absolute;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:2px solid #22D3EE;animation:rec-rip .7s ${SOFT} forwards}
@keyframes rec-rip{from{transform:scale(.6);opacity:.9}to{transform:scale(2.8);opacity:0}}`
  document.head.append(css)
  const root = document.getElementById('root'), cam = document.createElement('div'), spot = document.createElement('div')
  cam.id = 'rec-cam'; spot.id = 'rec-spot'; root.before(cam); cam.append(root, spot)
  const layer = document.createElement('div'); layer.id = 'rec-layer'; layer.popover = 'manual'
  layer.innerHTML = `<div id="rec-ring"></div><div id="rec-card"><span class="n"></span><b></b><i></i></div>
<div id="rec-end"><p class="k">Thermal storage · AI forecast</p><b class="rec-cold">Meltline</b><span>rushtanu14.github.io/meltline</span><em>Free · open source · simulated, not yet tested on a real tank</em></div>
<div id="rec-capwrap"><div id="rec-cap"></div></div><div id="rec-chap"></div><div id="rec-prog"></div><div id="rec-cursor"></div>
<div id="rec-open"><p class="k">Sacramento, CA · September 6, 2022</p><b class="rec-hot">47 °C</b><p class="s">California's grid hits its all-time demand record</p></div>`
  document.body.after(layer); layer.showPopover()

  // Camera: the whole app sits in #rec-cam, so a transform frames any part of the page. Boxes are layout offsets, so they ignore the current transform.
  const W = innerWidth, H = innerHeight, TOP = 40, BOT = 190
  const box = (el) => { let x = 0, y = 0, e = el; while (e && e !== cam) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent } return [x, y, x + el.offsetWidth, y + el.offsetHeight] }
  const union = (sels) => { const bs = [].concat(sels).map((s) => box(document.querySelector(s))); return [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...bs.map((v) => v[i]))) }
  const move = (x, y, k, dur, ease = E) => { cam.style.transition = `transform ${dur}s ${ease}`; cam.style.transform = `translate(${x}px,${y}px) scale(${k})` }
  let drift
  window.recCam = (sels, want = 1.15, dur = 1.6) => {
    clearTimeout(drift)
    if (!sels) return move(0, 0, 1, dur)
    const [x0, y0, x1, y1] = union(sels), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, dx = W / 2, dy = TOP + (H - TOP - BOT) / 2
    const k = Math.min(want, (W * 0.9) / (x1 - x0), ((H - TOP - BOT) * 0.95) / (y1 - y0))
    const sy = scrollY // the hero's CTA scrolls the page for real, so framing adds the scroll back
    move(dx - k * cx, dy - k * cy + sy, k, dur)
    drift = setTimeout(() => { const k2 = k * 1.035; move(dx - k2 * cx, dy - k2 * cy + sy, k2, 11, 'cubic-bezier(.25,.6,.3,1)') }, dur * 1000) // slow push-in while holding
  }
  window.recSpot = (sels, pad = 16) => {
    if (!sels) { spot.style.opacity = '0'; return }
    const [x0, y0, x1, y1] = union(sels), pos = { left: x0 - pad + 'px', top: y0 - pad + 'px', width: x1 - x0 + 2 * pad + 'px', height: y1 - y0 + 2 * pad + 'px' }
    if (spot.style.opacity !== '1') { spot.style.transition = 'none'; Object.assign(spot.style, pos); void spot.offsetWidth; spot.style.transition = ''; spot.style.opacity = '1' } else Object.assign(spot.style, pos)
  }
})
const $ = (fn, arg) => p.evaluate(fn, arg)
const cam = (sels, k, dur) => $(([s, k, d]) => window.recCam(s, k, d), [sels, k, dur])
const spot = (sels, pad) => $(([s, pad]) => window.recSpot(s, pad), [sels, pad])
const cls = (id, c, on) => $(([id, c, on]) => document.getElementById(id).classList.toggle(c, on), [id, c, on])
const text = (id, v) => $(([id, v]) => { document.getElementById(id).textContent = v }, [id, v])
const top = () => $(() => { const l = document.getElementById('rec-layer'); l.hidePopover(); l.showPopover() }) // back above a dialog
const rect = (sel) => $((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }, sel)
const center = async (sel) => { const r = await rect(sel); return [r.x + r.w / 2, r.y + r.h / 2] }
const pointer = (x, y, d) => $(([x, y, d]) => Object.assign(document.getElementById('rec-cursor').style, { transition: `transform ${d}s cubic-bezier(.32,.72,0,1),opacity .5s`, opacity: '1', transform: `translate(${x}px,${y}px)` }), [x, y, d])
const hide = () => $(() => { document.getElementById('rec-cursor').style.opacity = '0' })
async function glide(x, y, d = 0.65) { await pointer(x, y, d); await p.mouse.move(x, y, { steps: 6 }); await sleep(d) }
async function click(sel) {
  const [x, y] = await center(sel); await glide(x, y); await sleep(0.12)
  await $(([x, y]) => { const r = document.createElement('div'); r.className = 'rec-ripple'; r.style.left = x + 'px'; r.style.top = y + 'px'; document.getElementById('rec-cursor').after(r); setTimeout(() => r.remove(), 800) }, [x, y])
  await p.mouse.down(); await sleep(0.07); await p.mouse.up(); await sleep(0.2)
}
async function drag(from, to) { // paints cells from..to one at a time, like a person would
  await glide(...(await center(`.cell[data-h="${from}"]`))); await p.mouse.down()
  for (let h = from + 1; h <= to; h++) { const [x, y] = await center(`.cell[data-h="${h}"]`); await pointer(x, y, 0.16); await p.mouse.move(x, y, { steps: 3 }); await sleep(0.17) }
  await p.mouse.up()
}
const pick = async (sel, v) => { await glide(...(await center(sel)), 0.5); await p.selectOption(sel, v, { force: true }); await sleep(0.3) }
// The chart's plot spans x = 44 .. W-14 in its own CSS px; k undoes the camera zoom.
const hourAt = async (h, d) => { const [x, y] = await $((h) => { const s = document.querySelector('.plot svg'), r = s.getBoundingClientRect(), W = s.parentElement.offsetWidth, k = r.width / W; return [r.x + k * (44 + ((h + 0.5) * (W - 58)) / 24), r.y + r.height * 0.45] }, h); await glide(x, y, d) }
const pause = () => $(() => { const b = document.querySelector('.play .ghost'); if (/pause/i.test(b.textContent)) b.click() })
const leave = async () => { await hide(); await p.mouse.move(4, 4) }
const setHour = (h) => $((h) => { const el = document.querySelector('.scrub input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(h)); el.dispatchEvent(new Event('input', { bubbles: true })) }, h)
const ring = (sel) => (sel ? rect(sel).then((r) => $((r) => Object.assign(document.getElementById('rec-ring').style, { opacity: '1', left: r.x - 8 + 'px', top: r.y - 8 + 'px', width: r.w + 16 + 'px', height: r.h + 16 + 'px' }), r)) : $(() => { document.getElementById('rec-ring').style.opacity = '0' }))
const dialog = (js) => $((js) => document.querySelector('dialog').scrollTo({ top: js, behavior: 'smooth' }), js)

// What happens on screen when each sentence starts. Indexes match the sentences in script.mjs.
const ACT = {
  problem: [() => $(() => { const o = document.getElementById('rec-open'); o.classList.add('go'); setTimeout(() => o.classList.add('more'), 4300) }),
    () => $(() => { document.getElementById('rec-hold').remove(); document.getElementById('rec-open').style.opacity = '0' }),
    async () => { await spot('.artifact', 14); await click('.seg.mini button:nth-child(1)'); await sleep(1.1); await click('.seg.mini button:nth-child(2)') }],
  forecast: [async () => { await spot(null); await click('.cta-primary'); await hide(); await sleep(1.3); await cam('.chart', 1.3); await spot('.chart') }, async () => { await sleep(0.4); await hourAt(17); await sleep(1.4); await spot(['.chart', '.kpi.peak']) }],
  tank: [async () => { await leave(); await cam(['.tank', '.settings'], 1.15); await spot('.tank') }, async () => { await cam('.plan', 1.25); await spot('.cells', 12); await sleep(1.7); await drag(5, 9) }],
  timer: [async () => { await spot('.presets', 10); await click('.presets .p-timer'); await sleep(0.4); await spot('.cells', 12) },
    async () => { await leave(); await cam(['.chart', '.kpis'], 1.2); await spot('.chart'); await sleep(1.6); await ring('.callout'); await sleep(2.2); await ring('.kpi.delta') },
    async () => { await ring(null); await cam('.plan', 1.25); await spot('.cells', 12); await sleep(1.7); await glide(...(await center('.cell[data-h="6"]'))); await sleep(2.2); await glide(...(await center('.cell[data-h="23"]'))) }],
  plan: [async () => { await leave(); await spot('.presets', 10); await click('.presets .p-best'); await sleep(0.3); await spot('.cells', 12) },
    async () => { await hide(); await cam(['.chart', '.plan'], 1.05); await spot(['.chart', '.plan'], 14) },
    async () => { await spot(null); await cam(null, 1, 1.4); await setHour(5); await $(() => document.querySelector('.play .ghost').click()) },
    async () => { await cam('.kpis', 1.5); await spot(['.kpi.peak', '.kpi.delta'], 10) },
    async () => { await pause(); await spot(null); await cam(null, 1, 1.2); await sleep(1.3); await hourAt(8, 0.8); await hourAt(13, 1.1); await hourAt(17, 1.1) }],
  goals: [async () => { await leave(); await spot('.goals', 10); await sleep(1.2); await click('.goals button:nth-child(2)'); await sleep(0.5); await spot('.chart') },
    async () => { await hide(); await cam('.chart', 1.25); await sleep(3.6); await cam('.kpis', 1.5); await spot('.kpi.delta', 10) },
    async () => { await cam(null, 1, 1.4); await spot('.goals', 10); await sleep(1.6); await click('.goals button:nth-child(3)'); await sleep(0.6); await spot('.kpis', 10) }],
  physics: [async () => { await click('.goals button:nth-child(1)'); await spot('.settings'); await sleep(1.2); await pick('.controls label:nth-child(2) select', '40'); await sleep(0.6); await spot(['.kpis', '.settings']) },
    async () => { await pick('.controls label:nth-child(2) select', '20'); await spot('.controls label.check', 10) },
    async () => { await click('.controls label.check input'); await sleep(0.6); await spot('.kpis', 10) }],
  trust: [async () => { await click('.controls label.check input'); await hide(); await spot(null); await sleep(1.2); await click('.trust-open'); await top() },
    async () => { await hide(); await sleep(0.4); await ring('.trust .split') },
    async () => { await ring('.trust table.acc'); await sleep(3.4); await ring('.trust table:not(.acc)') },
    async () => { await ring(null); await dialog(4000) }],
  live: [async () => { await dialog(0); await sleep(0.6); await click('.trust header .ghost'); await top(); await spot('.scenario', 10); await sleep(0.4); await click('.scenario .seg button:nth-child(2)')
    await p.waitForFunction(() => document.querySelector('.day-note')?.textContent.includes('Perth'), null, { timeout: 30000 }); await hide(); await spot(['.scenario', '.scene'], 10) },
    async () => { await spot('.presets', 10); await sleep(0.6); await click('.presets .p-best'); await hide(); await sleep(0.8); await spot(['.chart', '.kpis'], 12) }],
  end: [async () => { await spot(null); await cls('rec-end', 'on', true) }, async () => {}, async () => {}],
}
const HOLD = { problem: 0.4, forecast: 0.8, tank: 0.4, timer: 1.0, plan: 1.2, goals: 0.9, physics: 1.0, trust: 0.4, live: 2.6, end: 2.6 }

await cam(null, 1, 0) // the first shot, the hero, hidden behind the cold open
const shots = [], writes = [], cdp = await ctx.newCDPSession(p)
cdp.on('Page.screencastFrame', (f) => {
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  const n = `${String(shots.length).padStart(5, '0')}.jpg`; shots.push([f.metadata.timestamp, n]); writes.push(fs.promises.writeFile(FRAMES + n, Buffer.from(f.data, 'base64')))
})
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 84, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 2 }); await sleep(0.6)
const t0 = now(), cues = []
for (const [i, [id, chapter, lines]] of SCENES.entries()) {
  await text('rec-chap', `${String(i + 1).padStart(2, '0')} / ${SCENES.length}  ·  ${chapter}`); await $((w) => { document.getElementById('rec-prog').style.width = w }, `${((i + 1) / SCENES.length) * 100}%`)
  if (id !== 'problem' && id !== 'end') { // chapter card over the first sentence, while the camera moves behind it
    await $(([n, c]) => { const k = document.getElementById('rec-card'); k.querySelector('.n').textContent = n; k.querySelector('b').textContent = c; k.classList.add('on'); setTimeout(() => k.classList.remove('on'), 1700) }, [String(i + 1).padStart(2, '0'), chapter])
  }
  for (const [k, [cap]] of lines.entries()) {
    await $(() => { document.getElementById('rec-cap').style.opacity = '0' }); await sleep(0.18)
    const at = now() - t0; await $((c) => { const e = document.getElementById('rec-cap'); e.textContent = c; e.style.opacity = '1' }, cap); cues.push({ id: `${id}-${k}`, t: at, text: cap })
    await ACT[id][k]()
    const left = at + len[`${id}-${k}`] + 0.3 - (now() - t0); if (left > 0) await sleep(left)
  }
  await sleep(HOLD[id])
}
const end = now() - t0; await sleep(0.3); await cdp.send('Page.stopScreencast'); await Promise.all(writes); await b.close()
const first = shots.findLastIndex(([a]) => a <= t0 + 0.02), frames = shots.slice(Math.max(0, first)).map(([a, n]) => [Math.max(0, a - t0), n])
fs.writeFileSync(OUT + 'take.json', JSON.stringify({ end, cues, frames }))
console.log(`${end.toFixed(1)} s, ${frames.length} frames, ${cues.length} cues`)
