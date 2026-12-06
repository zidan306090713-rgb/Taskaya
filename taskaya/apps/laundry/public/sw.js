// Service worker بتاع بوابة المغاسل: بيستقبل Web Push ويعرض الإشعار حتى لو البوابة مقفولة
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    (async () => {
      await self.registration.showNotification(d.title || 'TASKAYA', {
        body: d.body || '',
        tag: d.tag || undefined,
        renotify: !!d.tag,
        requireInteraction: true,
        dir: 'rtl',
        lang: 'ar',
        icon: '/favicon.svg',
        data: { url: d.url || '/' },
      });
      // لو البوابة مفتوحة: حدّث الطلبات فورًا (من غير polling)
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      wins.forEach((c) => c.postMessage({ type: 'taskaya:refresh' }));
    })(),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const win = wins.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) {
        win.postMessage({ type: 'taskaya:open', url });
        return win.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
