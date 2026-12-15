/* Lembretes do DinDin. Não intercepta navegação nem guarda cache do app. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'DinDin';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Você tem um lembrete no DinDin.',
    tag: data.tag || 'dindin-push',
    data: { url: data.url || './' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (!('focus' in client)) continue;
      await client.focus();
      if (target && 'navigate' in client) {
        try { await client.navigate(target); } catch (_) {}
      }
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
