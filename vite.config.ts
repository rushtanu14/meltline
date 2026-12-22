import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { normalizePath, transformWithOxc, type Plugin } from 'vite'

// The distributed MapLibre JS and worker each bundle their own copy of the
// renderer dependencies. Build the pinned package's two source entries together
// so the browser can cache the shared modules once. Development uses the package as-is.
function mapModules(): Plugin {
  const root = normalizePath(dirname(fileURLToPath(import.meta.resolve('maplibre-gl/package.json'))))
  const workerUrl = '\0maplibre-worker-url'
  return {
    name: 'meltline-map-modules', apply: 'build', enforce: 'pre',
    resolveId(id) {
      if (id === 'maplibre-gl') return root + '/src/index.ts'
      if (id === 'maplibre-gl/dist/maplibre-gl-worker.mjs?url') return workerUrl
    },
    transform(code, id) {
      if (!id.startsWith(root + '/') || !id.endsWith('.ts')) return
      // MapLibre subclasses declare typed arrays initialized by the base
      // constructor. Emitting those declarations as fields clears the arrays.
      return transformWithOxc(code, id, { tsconfig: { compilerOptions: { useDefineForClassFields: false } } })
    },
    load(id) {
      if (id !== workerUrl) return
      const ref = this.emitFile({ type: 'chunk', id: root + '/src/source/worker.ts', name: 'maplibre-worker' })
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref
    },
  }
}

// A failed install leaves the previous complete release active.
function offlineReplay(): Plugin {
  return {
    name: 'meltline-offline-replay', apply: 'build', enforce: 'post',
    writeBundle({ dir }) {
      if (!dir) return
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(f => f.isFile() && f.name !== 'sw.js' && !f.name.endsWith('.map'))
        // Offline mode uses the 2D map. Defer the online-only renderer until the city scan opens.
        .filter(f => !/^_?maplibre[-~]/.test(f.name))
        .map(f => join(f.parentPath, f.name).slice(dir.length + 1).replaceAll('\\', '/')).sort()
      const script = readFileSync(new URL('./proof/offline-worker.js', import.meta.url), 'utf8')
      const hash = createHash('sha256').update(script)
      for (const file of files) hash.update(file).update(readFileSync(join(dir, file)))
      const version = hash.digest('hex').slice(0, 16)
      writeFileSync(join(dir, 'sw.js'), 'const version = ' + JSON.stringify(version) +
        ', manifest = ' + JSON.stringify(files) + '\n' + script)
    },
  }
}

export default defineConfig({
  base: '/meltline/',
  plugins: [react(), mapModules(), offlineReplay()],
  build: {
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'maplibre-render', test: /maplibre-gl\/src\/(render|shaders)\//, entriesAware: true, priority: 1 },
            { name: 'maplibre-core', test: /maplibre-gl\/src\//, entriesAware: true },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, '.claude/**', 'video/**', 'e2e/**'],
    coverage: {
      provider: 'v8', include: ['src/**/*.{ts,tsx}'], reporter: ['text', 'json-summary'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
})
