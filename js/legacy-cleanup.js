// 一次性清理旧 Web 版留下的 Service Worker 注册与缓存；新版本自身不再注册 Service Worker。
// 旧版浏览器里可能还缓存着带键盘闪烁光标的页面，打开新版本时先把这些残留清干净。
export async function cleanupLegacyWebState(nav = typeof navigator !== 'undefined' ? navigator : null,
  cacheStorage = typeof caches !== 'undefined' ? caches : null) {
  if (nav && 'serviceWorker' in nav) {
    try {
      const registrations = await nav.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(reg => reg.unregister()));
    } catch { /* 不支持或隐私模式时忽略 */ }
  }
  if (cacheStorage && typeof cacheStorage.keys === 'function') {
    try {
      const keys = await cacheStorage.keys();
      await Promise.all(keys
        .filter(key => key.startsWith('mahjong-go:') || key === 'mahjong-v1')
        .map(key => cacheStorage.delete(key)));
    } catch { /* 缓存 API 不可用时忽略 */ }
  }
}
