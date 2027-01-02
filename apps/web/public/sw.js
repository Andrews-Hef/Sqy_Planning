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
 * Notifications. The message received is a single encrypted letter, on purpose: the
 * push services of Google, Apple and Mozilla learn nothing. So the text is the same
 * for everyone, and the details are in the app, once signed in.
 */
const SERVICE = {
  title: 'Rappel de service',
  body: 'Vous avez un service bientôt. Ouvrez Rassemble pour voir le jour ou répondre.',
  tag: 'service',
  page: '/portal/agenda',
}
const ANNOUNCEMENT = {
  title: 'Nouvelle annonce',
  body: 'Il y a du nouveau dans les actualités. Ouvrez Rassemble pour les lire.',
  tag: 'announcement',
  page: '/portal/news',
}
/** Neither the text nor who wrote it: this may show on a locked screen. */
const PRIVATE_MESSAGE = {
  title: 'Nouveau message',
  tag: 'message',
  page: '/portal/messages',
}
const KINDS = { a: ANNOUNCEMENT, m: PRIVATE_MESSAGE }

self.addEventListener('push', (event) => {
  // Same letters as MESSAGE, in apps/api/src/reminders/push.ts. No message: a device known before there were any.
  const { title, body, tag, page } = KINDS[event.data?.text()] ?? SERVICE
  event.waitUntil(self.registration.showNotification(title, { body, tag, data: page, icon: '/apple-touch-icon.png', lang: 'fr' }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const page = event.notification.data ?? SERVICE.page
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (windows) => {
      const [open] = windows
      if (!open) return self.clients.openWindow(page)
      await open.focus()
      return open.navigate(page)
    }),
  )
})
