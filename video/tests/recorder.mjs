import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

function scratch(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meltline-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

test('a failed browser preflight preserves all previous frames, even the old flat layout', t => {
  const root = scratch(t)
  const video = path.join(root, 'video')
  const out = path.join(video, 'out')
  fs.mkdirSync(path.join(root, 'src'))
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true })
  fs.writeFileSync(path.join(out, 'frames', '001.jpg'), 'existing frame')
  fs.writeFileSync(path.join(out, 'voice.json'), '{}')
  for (const file of fs.readdirSync(path.resolve(import.meta.dirname, '..'))) {
    if (file.endsWith('.mjs')) fs.copyFileSync(path.resolve(import.meta.dirname, '..', file), path.join(video, file))
  }
  fs.symlinkSync(path.resolve(import.meta.dirname, '../tools'), path.join(video, 'tools'), 'dir')
  fs.symlinkSync(path.resolve(import.meta.dirname, '../tools/node_modules'), path.join(video, 'node_modules'), 'dir')
  const failed = spawnSync(process.execPath, ['record.mjs', 'http://127.0.0.1:1/meltline/'], { cwd: video, encoding: 'utf8', timeout: 15000 })
  assert.equal(failed.status, 1, failed.stderr)
  assert.match(failed.stderr, /net::ERR_|ECONNREFUSED/)
  assert.deepEqual(fs.readdirSync(path.join(out, 'frames')), ['001.jpg'])
  assert.equal(fs.readFileSync(path.join(out, 'frames', '001.jpg'), 'utf8'), 'existing frame')
  assert.deepEqual(fs.readdirSync(out).sort(), ['frames', 'voice.json'])
})

test('a broken recording or mix cannot be promoted over another take', async t => {
  const root = scratch(t)
  const { stageTake } = await import('../takes.mjs')
  const complete = async dir => fs.writeFileSync(path.join(dir, 'sample.mp4'), 'new')
  const first = await stageTake(root, complete)
  await assert.rejects(stageTake(root, async dir => {
    fs.writeFileSync(path.join(dir, 'sample.mp4'), 'partial')
    throw new Error('mix failed')
  }), /mix failed/)
  const second = await stageTake(root, complete)
  assert.notEqual(first, second)
  assert.equal(fs.readFileSync(path.join(first, 'sample.mp4'), 'utf8'), 'new')
  assert.equal(fs.readdirSync(root).filter(x => x.startsWith('take-')).length, 2)
})

test('frame trimming keeps the first image and never appends a negative duration', async () => {
  const { trimFrames } = await import('../takes.mjs')
  assert.deepEqual(trimFrames([[99, 'a'], [100.1, 'b'], [102.5, 'c'], [103, 'd']], 100, 2),
    [[0, 'a'], [0.1, 'b']])
  assert.throws(() => trimFrames([], 0, 10), /no frames/i)
})

test('the mixer encodes audio and video with the matching caption and a contact sheet', async t => {
  const { ffmpeg } = await import('../tools/deps.mjs')
  const { mix } = await import('../mix.mjs')
  const dir = scratch(t)
  const ff = (...args) => {
    const result = spawnSync(ffmpeg.path, ['-v', 'error', ...args], { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
  }
  fs.mkdirSync(path.join(dir, 'frames'))
  fs.mkdirSync(path.join(dir, 'voice'))
  ff('-f', 'lavfi', '-i', 'color=blue:size=320x180', '-frames:v', '1', 'frames/001.jpg')
  ff('-f', 'lavfi', '-i', 'sine=frequency=500:duration=1', 'voice/voice-0.wav')
  fs.writeFileSync(path.join(dir, 'voice', 'voice.json'), JSON.stringify({ 'voice-0': 1 }))
  fs.writeFileSync(path.join(dir, 'take.json'), JSON.stringify({
    end: 4.5, cues: [{ id: 'voice-0', text: 'Test cue', t: .5 }], frames: [[0, '001.jpg']],
  }))
  mix(dir)
  ff('-xerror', '-i', 'meltline-demo.mp4', '-map', '0:v', '-map', '0:a', '-f', 'null', '-')
  assert.equal(fs.readFileSync(path.join(dir, 'meltline-demo.srt'), 'utf8'),
    '1\n00:00:00,600 --> 00:00:02,000\nTest cue\n')
  assert.ok(fs.statSync(path.join(dir, 'sheet.jpg')).size > 0)
})
