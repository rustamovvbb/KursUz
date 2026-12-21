self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data?.json() || {}
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'KursUz', {
      body: data.body || 'KursUz',
      icon: new URL('icon-192.png', self.registration.scope).href,
      tag: data.tag || 'kursuz',
    })
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope
      const url = scope + '#/alerts'
      const windows = await clients.matchAll({ type: 'window' })
      for (const w of windows)
        if (w.url.startsWith(scope)) {
          try {
            await w.navigate(url)
            return await w.focus()
          } catch {}
        }
      return clients.openWindow(url)
    })()
  )
})
