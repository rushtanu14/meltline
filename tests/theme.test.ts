import fs from 'node:fs'
import { expect, test } from 'vitest'
import { color } from '../src/theme'

test('styles.css :root mirrors every colour token in theme.ts', () => {
  const css = fs.readFileSync('src/styles.css', 'utf8') // vitest runs from the project root
  for (const [k, v] of Object.entries(color)) expect(css, k).toContain(`--${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}: ${v};`)
})
