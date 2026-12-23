// Lets the installed app open without signal. Data is kept separately by the app itself.
const CACHE = 'two-spoons'
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), page = await fetch('./', { cache: 'no-cache' }), html = await page.clone().text()
  await c.put('./', page)
  await c.addAll([...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]))
  self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return
  e.respondWith((async () => {
    const c = await caches.open(CACHE)
    if (e.request.mode === 'navigate') {
      try {
        const r = await fetch(e.request, { signal: AbortSignal.timeout(4000) })
        if (r.ok) await c.put('./', r.clone())
        return r
      } catch { return (await c.match('./')) ?? Response.error() }
    }
    const hit = await c.match(e.request)
    if (hit) return hit
    const r = await fetch(e.request)
    if (r.ok) await c.put(e.request, r.clone())
    return r
  })())
})
