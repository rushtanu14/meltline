import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/meltline/',
  plugins: [react()],
  test: { environment: 'jsdom', exclude: [...configDefaults.exclude, '.claude/**'] }, // old agent worktrees hold stale copies of the tests
})
