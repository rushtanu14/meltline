// The Vite build supplies the exact manifest and a content-derived cache name.
// Cache only Meltline's static files. Third-party requests always bypass this worker.
const scope = self.registration.scope
const assets = new Set(manifest.map(path => new URL(path, scope).href))
const prefix = 'meltline:' + scope + ':'
const name = prefix + version

self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(
    [...assets].map(url => new Request(url, { cache: 'reload' })),
  )))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== name).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  url.search = ''
  if (url.href === scope) url.pathname += 'index.html'
  if (!assets.has(url.href)) return
  // An offline refresh always gets the HTML and chunks of the same installation.
  event.respondWith(caches.open(name).then(async cache => (await cache.match(url.href)) || fetch(req)))
})
