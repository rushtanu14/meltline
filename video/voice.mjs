// Narration with the free Kokoro voice (Apache 2.0), one file per sentence. node video/voice.mjs
import fs from 'node:fs'; import { KokoroTTS } from 'kokoro-js'; import { SCENES, OUT } from './script.mjs'
fs.mkdirSync(OUT + 'voice', { recursive: true })
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' }), len = {}
for (const [id, , lines] of SCENES) for (const [k, [cap, say]] of lines.entries()) {
  const a = await tts.generate(say ?? cap, { voice: 'af_heart', speed: 1 }); await a.save(`${OUT}voice/${id}-${k}.wav`)
  len[`${id}-${k}`] = a.audio.length / a.sampling_rate
}
fs.writeFileSync(OUT + 'voice.json', JSON.stringify(len, null, 1))
console.log(Object.values(len).reduce((a, b) => a + b, 0).toFixed(1), 's of speech in', Object.keys(len).length, 'lines')
