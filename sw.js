// 旧版 Web 版曾注册 Service Worker 并缓存整套页面。这里保留一个自卸载的清理工作线程：
// 旧版页面再次调用 navigator.serviceWorker.register('./sw.js') 时会自动升级到本文件，
// 随后清空 mahjong-go 相关缓存、注销自己并让旧页面重新联网加载，避免旧键盘光标一直残留。
// 新版本（js/main.js）不再注册 Service Worker，新访客不会触发本文件。
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      for (const key of await caches.keys()) {
        if (key.startsWith('mahjong-go:') || key === 'mahjong-v1') await caches.delete(key);
      }
    } catch { /* ignore */ }
    try { await self.registration.unregister(); } catch { /* ignore */ }
    try {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        try { client.navigate(client.url); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  })());
});
