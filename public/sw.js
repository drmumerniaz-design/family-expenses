// Newest version from the internet first; the saved one only when offline. Never touches database calls.
const NAME = 'family-expenses'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const r = e.request, page = r.mode === 'navigate'
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  const key = page ? '/' : r
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(NAME).then((c) => c.put(key, copy))) }
    return res
  }).catch(async () => (await caches.match(key)) || Response.error()))
})
