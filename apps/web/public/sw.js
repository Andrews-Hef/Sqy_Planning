/*
 * Minimal service worker: shows a "no connection" page when a page can't be
 * reached. That is all it does.
 *
 * It caches a single static file (offline.html). Pages always come from the
 * network, so nobody stays on an old version, and it never touches /api,
 * /socket.io or any other request: no member data is ever stored here.
 * Change the number in CACHE whenever offline.html changes.
 */
const CACHE = 'rassemble-offline-1'
const OFFLINE = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: 'reload' }))))
  // Take over at once: no old worker waiting for every tab to close.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  const { pathname } = new URL(request.url)
  if (pathname.startsWith('/api') || pathname.startsWith('/socket.io')) return
  event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) ?? Response.error()))
})
