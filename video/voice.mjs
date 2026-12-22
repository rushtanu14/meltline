// Cache one immutable narration per script and voice. Each take receives the matching audio.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { loadNarrator } from './tools/deps.mjs'
import { SCENES } from './script.mjs'

const model = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const options = { voice: 'af_heart', speed: 1 }
const key = createHash('sha256').update(JSON.stringify([model, options, SCENES])).digest('hex').slice(0, 20)
const folder = fileURLToPath(new URL('./out/narration/', import.meta.url))
export async function narrate() {
  const cached = path.join(folder, key)
  if (fs.existsSync(path.join(cached, 'voice.json'))) return cached
  fs.mkdirSync(folder, { recursive: true })
  const draft = fs.mkdtempSync(path.join(folder, 'pending-'))
  const { KokoroTTS } = await loadNarrator()
  const tts = await KokoroTTS.from_pretrained(model, { dtype: 'fp32', device: 'cpu' })
  const lengths = {}
  for (const [id, , lines] of SCENES) for (const [k, [cap, say]] of lines.entries()) {
    const cue = id + '-' + k
    const a = await tts.generate(say ?? cap, options)
    await a.save(path.join(draft, cue + '.wav'))
    lengths[cue] = a.audio.length / a.sampling_rate
  }
  fs.writeFileSync(path.join(draft, 'voice.json'), JSON.stringify(lengths, null, 2))
  fs.renameSync(draft, cached)
  return cached
}
if (import.meta.main) {
  const cached = await narrate()
  const lengths = JSON.parse(fs.readFileSync(path.join(cached, 'voice.json')))
  console.log(Object.values(lengths).reduce((a, b) => a + b, 0).toFixed(1), 's of speech in', Object.keys(lengths).length, 'lines', cached)
}
