// Recorder-only camera and captions. The deployed app never imports this module.
export async function installOverlay(p) {
  await p.evaluate(() => {
  const E = 'cubic-bezier(.65,0,.35,1)', SOFT = 'cubic-bezier(.32,.72,0,1)', MONO = "'JetBrains Mono Variable',ui-monospace,Menlo,monospace"
  const css = document.createElement('style')
  css.textContent = `#rec-cam{position:relative;transform-origin:0 0} .site-nav{visibility:hidden} body{overflow-anchor:none} #rec-cam *{animation-timeline:auto!important}
#rec-spot{position:absolute;z-index:6;pointer-events:none;border-radius:30px;opacity:0;box-shadow:0 0 0 1px rgb(255 255 255/.22),0 0 60px 6px rgb(34 211 238/.14),0 0 90px 4000px rgb(5 8 13/.6);transition:left 1.5s ${E},top 1.5s ${E},width 1.5s ${E},height 1.5s ${E},opacity .9s ${E}}
#rec-layer{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;overflow:hidden;font-family:'Geist Variable',sans-serif;color:#E2E8F0}
#rec-layer *{pointer-events:none;box-sizing:border-box} #rec-layer .rec-credit{position:absolute;right:30px;bottom:16px;font:500 13px/1 ${MONO};color:#cbd5e1}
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
<div id="rec-end"><p class="k">Thermal storage · AI forecast</p><b class="rec-cold">Meltline</b><span>rushtanu14.github.io/meltline</span><em>Open source · simulation · narration by Kokoro</em></div>
<div id="rec-capwrap"><div id="rec-cap"></div></div><div id="rec-chap"></div><div class="rec-credit"></div><div id="rec-prog"></div><div id="rec-cursor"></div>
<div id="rec-open"><p class="k">Sacramento, CA · September 6, 2022</p><b class="rec-hot">47 °C</b><p class="s">How much can a tank of stored cold help?</p></div>`
  document.body.append(layer); layer.showPopover()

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
}
