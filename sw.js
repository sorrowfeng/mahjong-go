// 按注册范围隔离缓存，兼容站点根目录和 GitHub Pages 的项目子路径。
const SCOPE = self.registration.scope;
const CACHE_PREFIX = 'mahjong-go:' + SCOPE + ':';
const CACHE = CACHE_PREFIX + 'v2';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/reset.css',
  './css/main.css',
  './css/board.css',
  './css/tile.css',
  './css/animations.css',
  './css/tutorial.css',
  './js/constants.js',
  './js/tileDefinitions.js',
  './js/boardState.js',
  './js/gameLogic.js',
  './js/movementLogic.js',
  './js/pairDetection.js',
  './js/hintSystem.js',
  './js/renderer.js',
  './js/animationController.js',
  './js/soundController.js',
  './js/bgmController.js',
  './js/imagePreload.js',
  './js/timer.js',
  './js/modes.js',
  './js/score.js',
  './js/items.js',
  './js/levels.js',
  './js/achievements.js',
  './js/particles.js',
  './js/themes.js',
  './js/stats.js',
  './js/settings.js',
  './js/dragController.js',
  './js/announcer.js',
  './js/keyboardNav.js',
  './js/share.js',
  './js/tutorial.js',
  './js/gameController.js',
  './js/main.js',
  './js/sw-register.js',
  './assets/icon.ico',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

for (const [suit, count] of Object.entries({ wan: 9, tiao: 9, tong: 9, feng: 4, jian: 3 })) {
  for (let i = 1; i <= count; i++) APP_SHELL.push(`./assets/images/tiles/${suit}_${i}.png`);
}

const urls = new Set(APP_SHELL.map(file => new URL(file, SCOPE).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll([...urls]))
    .then(() => self.skipWaiting()));
});

async function clearOldCaches() {
  for (const key of await caches.keys()) {
    if (key.startsWith(CACHE_PREFIX) && key !== CACHE) {
      await caches.delete(key);
    } else if (key === 'mahjong-v1') {
      // 旧版没有按 scope 分区，保留可能属于同域其他项目的缓存。
      const entries = await (await caches.open(key)).keys();
      if (entries.length && entries.every(request => urls.has(request.url))) await caches.delete(key);
    }
  }
}

self.addEventListener('activate', event => {
  event.waitUntil(clearOldCaches().then(() => self.clients.claim()));
});

// 牌图和图标优先使用本版本缓存，页面与脚本优先联网。离线时带查询参数的入口也能命中。
async function load(request, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url);
  if (cached && /\.(png|ico)$/i.test(url)) return cached;
  try {
    const response = await fetch(request);
    if (!response.ok) return cached || response;
    await cache.put(url, response.clone()).catch(() => {});
    return response;
  } catch {
    return cached || Response.error();
  }
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (urls.has(url.href)) event.respondWith(load(event.request, url.href));
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
