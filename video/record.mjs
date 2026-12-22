// node video/record.mjs [--dry-run | --gallery] [local preview URL]
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from './tools/deps.mjs'
import { narrate } from './voice.mjs'
import { mix } from './mix.mjs'
import { installOverlay } from './overlay.mjs'
import { walkthrough } from './walkthrough.mjs'
import { stageTake, trimFrames } from './takes.mjs'

const args = process.argv.slice(2)
const preview = args.find(arg => !arg.startsWith('--')) ?? 'http://127.0.0.1:4173/meltline/'
const root = path.join(import.meta.dirname, 'out', 'takes')
if (args.some(arg => arg !== preview && !['--gallery', '--dry-run'].includes(arg))) {
  throw new Error('Usage: node video/record.mjs [--dry-run | --gallery] [URL]')
}

async function openApp(browser, film) {
  const context = await browser.newContext({
    viewport: film ? { width: 1600, height: 900 } : { width: 1600, height: 1066 },
    deviceScaleFactor: film ? 1.2 : 1.5, reducedMotion: film ? 'no-preference' : 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(14000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const response = await page.goto(preview, { waitUntil: 'domcontentloaded' })
  if (!response.ok()) throw new Error('App returned ' + response.status())
  await page.locator('.kpis').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('[data-offline-ready="true"]').waitFor()
  const build = await page.locator('script[type=module][src]').evaluateAll(nodes => nodes.map(n => n.src).join(' '))
  function check() {
    if (errors.length) throw new Error(errors.join('\n'))
  }
  return { page, build, check }
}

async function film(page, dir, lengths) {
  const folder = path.join(dir, 'frames')
  fs.mkdirSync(folder)
  await installOverlay(page)
  const cdp = await page.context().newCDPSession(page)
  const shots = [], pending = new Set()
  let failure
  cdp.on('Page.screencastFrame', frame => {
    cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
    const name = String(shots.length).padStart(5, '0') + '.jpg'
    shots.push([frame.metadata.timestamp, name])
    const write = fs.promises.writeFile(path.join(folder, name), Buffer.from(frame.data, 'base64'), { flag: 'wx' })
      .catch(e => { failure = e }).finally(() => pending.delete(write))
    pending.add(write)
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 87, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 2 })
  await delay(550)
  const { end, cues, start } = await walkthrough(page, { lengths })
  await cdp.send('Page.stopScreencast')
  await Promise.all(pending)
  if (failure) throw failure
  const frames = trimFrames(shots, start, end)
  if (end >= 179 || frames.at(-1)[0] < end - 5) throw new Error('Take too long or capture stopped early')
  console.log(end.toFixed(1), 'seconds,', frames.length, 'frames,', cues.length, 'captions')
  return { end, cues, frames }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  try {
    const rehearsal = await openApp(browser, false)
    const gallery = new Map()
    await walkthrough(rehearsal.page, { gallery })
    rehearsal.check()
    await rehearsal.page.context().close()
    console.log('Preflight passed.', gallery.size, 'gallery scenes.')
    if (args.includes('--dry-run')) return

    const ready = await stageTake(root, async dir => {
      const shots = path.join(dir, 'shots')
      fs.mkdirSync(shots)
      for (const [name, data] of gallery) fs.writeFileSync(path.join(shots, name + '.jpg'), data)
      if (args.includes('--gallery')) return
      const audio = await narrate()
      fs.cpSync(audio, path.join(dir, 'voice'), { recursive: true })
      const lengths = JSON.parse(fs.readFileSync(path.join(audio, 'voice.json')))
      const take = await openApp(browser, true)
      if (take.build !== rehearsal.build) throw new Error('Build changed after preflight')
      const capture = await film(take.page, dir, lengths)
      take.check()
      await take.page.context().close()
      fs.writeFileSync(path.join(dir, 'take.json'), JSON.stringify({ build: take.build, ...capture }))
      mix(dir)
    })
    console.log('Ready:', ready)
  } finally {
    await browser.close()
  }
}

await main()
