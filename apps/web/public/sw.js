/*
 * Minimal service worker: shows a "no connection" page when a page can't be
 * reached, and the reminders at the end of this file. That is all it does.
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

/*
 * Reminder before a service. The message received is empty, on purpose: the push
 * services of Google, Apple and Mozilla learn nothing. So the text is the same for
 * everyone, and the details are in the app, once signed in.
 */
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Rappel de service', {
      body: 'Vous avez un service bientôt. Ouvrez Rassemble pour voir le jour ou répondre.',
      icon: '/apple-touch-icon.png',
      tag: 'service',
      lang: 'fr',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (windows) => {
      const [open] = windows
      if (!open) return self.clients.openWindow('/portal/schedule')
      await open.focus()
      return open.navigate('/portal/schedule')
    }),
  )
})
