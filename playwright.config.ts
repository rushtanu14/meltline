import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// Run against the built app so chunks, workers and offline caching match deployment.
const port = Number(process.env.PW_PORT ?? 43817)
const baseURL = `http://127.0.0.1:${port}/meltline/`
const localChrome = !process.env.CI && existsSync('/Applications/Google Chrome.app')

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: 'node_modules/.cache/playwright-results',
  forbidOnly: !!process.env.CI,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL ?? (localChrome ? 'chrome' : undefined),
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  // Vite normally permits only one preview per project. Use a dedicated, strict
  // test port so a separate demo preview can stay open during verification.
  webServer: { command: `npm run preview -- --port ${port} --strictPort --bypass-lock`, url: baseURL },
})
