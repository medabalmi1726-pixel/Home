/* eslint-disable no-undef */
// Lightweight Service Worker for Firebase Cloud Messaging (FCM) background chore alerts.
// Keeps payloads minimal so alerts work quickly even on slow or intermittent mobile connections.

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Hearth Family Hub', body: event.data.text() } };
  }

  const notification = payload.notification || {};
  const title = notification.title || 'Hearth Chore Alert';
  const options = {
    body: notification.body || 'A household chore was updated.',
    tag: (payload.data && payload.data.choreId) || 'hearth-chore-alert',
    renotify: true,
    data: payload.data || { url: '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
