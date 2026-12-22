// Mix the current staging directory only. The final decode checks both streams.
import fs from 'node:fs'
import { execFileSync as sh } from 'node:child_process'
import { ffmpeg } from './tools/deps.mjs'

export function mix(dir) {
  const OUT = dir + '/'
  const { end, cues, frames } = JSON.parse(fs.readFileSync(OUT + 'take.json')), len = JSON.parse(fs.readFileSync(OUT + 'voice/voice.json')), SR = 48000, LAG = 0.1
  const ff = (...a) => sh(ffmpeg.path, ['-n', '-loglevel', 'error', ...a], { maxBuffer: 1 << 28 })
  // narration: each sentence starts just after its caption appears
  const audio = new Float32Array(Math.ceil(end * SR))
  for (const c of cues) {
    const b = ff('-i', `${OUT}voice/${c.id}.wav`, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'), x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2), at = Math.round((c.t + LAG) * SR)
    audio.set(x.subarray(0, Math.max(0, audio.length - at)), at)
  }
  fs.writeFileSync(OUT + 'voice.f32', Buffer.from(audio.buffer))
  const file = (n) => `file 'frames/${n}'`
  fs.writeFileSync(OUT + 'frames.txt', frames.map(([t, n], i) => `${file(n)}\nduration ${((frames[i + 1]?.[0] ?? end) - t).toFixed(4)}`).join('\n') + `\n${file(frames.at(-1)[1])}\n`)
  // A quiet A-minor-9 / F-major-7 pad that crossfades every 16 s and ducks under the voice.
  const chord = (fs_) => '(' + fs_.map(([f, a]) => `${a}*sin(2*PI*${f}*t)`).join('+') + ')'
  const A = chord([[110, 1], [164.81, 0.7], [196, 0.5], [246.94, 0.4], [261.63, 0.35]]), F = chord([[87.31, 1], [130.81, 0.7], [164.81, 0.5], [220, 0.4], [261.63, 0.35]])
  const pad = `aevalsrc=exprs=0.05*(${A}*(0.5+0.5*cos(2*PI*t/32))+${F}*(0.5-0.5*cos(2*PI*t/32)))*(0.85+0.15*sin(2*PI*0.11*t)):s=${SR}:d=${end.toFixed(2)}`
  ff('-f', 'concat', '-safe', '0', '-i', OUT + 'frames.txt', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', OUT + 'voice.f32', '-f', 'lavfi', '-i', pad,
    '-filter_complex', [
      '[0:v]fps=30,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p[v]',
      '[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,asplit=2[vo][key]',
      `[2:a]lowpass=f=1800,aecho=0.8:0.55:220|440:0.3|0.2,loudnorm=I=-31:TP=-9,aresample=48000,afade=t=in:d=3,afade=t=out:st=${(end - 4).toFixed(2)}:d=4,aformat=sample_fmts=fltp:channel_layouts=mono[bed]`,
      '[bed][key]sidechaincompress=threshold=0.02:ratio=5:attack=30:release=600[duck]',
      // Older Linux builds lack amix's normalize switch. Undo its two-track averaging before limiting.
      '[vo][duck]amix=inputs=2:duration=first,volume=2,alimiter=limit=0.89[a]',
    ].join(';'), '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-profile:v', 'high', '-x264-params', 'aq-mode=3', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-map_metadata', '-1', '-t', end.toFixed(3), OUT + 'meltline-demo.mp4')
  const stamp = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace('.', ',')
  fs.writeFileSync(OUT + 'meltline-demo.srt', cues.map((c, i) => `${i + 1}\n${stamp(c.t + LAG)} --> ${stamp(Math.min(cues[i + 1]?.t ?? end, c.t + LAG + len[c.id] + 0.4, end))}\n${c.text}\n`).join('\n'))
  // contact sheet: the screen 2 s after each caption starts
  const at = (t) => frames.findLast(([a]) => a <= t)[1]
  fs.writeFileSync(OUT + 'sheet.txt', cues.map((c) => `${file(at(c.t + 2))}\nduration 1`).join('\n') + '\n')
  ff('-f', 'concat', '-safe', '0', '-i', OUT + 'sheet.txt', '-vf', `scale=480:270,tile=4x${Math.ceil(cues.length / 4)}`, '-frames:v', '1', '-q:v', '3', OUT + 'sheet.jpg')
  ff('-xerror', '-i', OUT + 'meltline-demo.mp4', '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-')
  console.log('wrote', OUT + 'meltline-demo.mp4', (fs.statSync(OUT + 'meltline-demo.mp4').size / 1e6).toFixed(1), 'MB')
}
