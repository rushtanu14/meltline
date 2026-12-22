import fs from 'node:fs'
import path from 'node:path'

// The final name exists only after the entire take (including the mix) passes.
export async function stageTake(root, produce) {
  fs.mkdirSync(root, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = fs.mkdtempSync(path.join(root, 'pending-' + stamp + '-'))
  const ready = path.join(root, path.basename(dir).replace(/^pending-/, 'take-'))
  try {
    await produce(dir)
    fs.renameSync(dir, ready)
    return ready
  } catch (cause) {
    throw new Error('Incomplete take kept in ' + dir + '. ' + cause.message, { cause })
  }
}

export function trimFrames(shots, start, end) {
  const first = Math.max(0, shots.findLastIndex(([at]) => at <= start))
  const frames = []
  for (const [at, name] of shots.slice(first)) {
    const seconds = frames.length ? Number((at - start).toFixed(4)) : 0
    if (at < start + end && seconds < end && (!frames.length || seconds > frames.at(-1)[0])) {
      frames.push([seconds, name])
    }
  }
  if (!frames.length) throw new Error('No frames captured')
  return frames
}
