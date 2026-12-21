// 按注册范围隔离缓存，兼容站点根目录和 GitHub Pages 的项目子路径。
const SCOPE = self.registration.scope;
const CACHE_PREFIX = 'mahjong-go:' + SCOPE + ':';
const CACHE = CACHE_PREFIX + 'v3';

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/reset.css",
  "./css/main.css",
  "./js/constants.js",
  "./js/storage.js",
  "./js/tileDefinitions.js",
  "./js/boardState.js",
  "./js/pairDetection.js",
  "./js/gameLogic.js",
  "./js/movementLogic.js",
  "./js/hintSystem.js",
  "./js/gesture.js",
  "./js/modes.js",
  "./js/score.js",
  "./js/items.js",
  "./js/levels.js",
  "./js/achievements.js",
  "./js/stats.js",
  "./js/settings.js",
  "./js/session.js",
  "./js/progress.js",
  "./js/kit.js",
  "./js/effects.js",
  "./js/menu.js",
  "./js/practice.js",
  "./js/table.js",
  "./js/sound.js",
  "./js/app.js",
  "./js/main.js",
  "./js/sw-register.js",
  "./assets/icon.ico",
  "./assets/icon-180.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/art/lake.png",
  "./assets/art/title.png",
  "./assets/art/ivory.png",
  "./assets/art/honey.png",
  "./assets/audio/deal.mp3",
  "./assets/audio/hammer.mp3",
  "./assets/audio/hint.mp3",
  "./assets/audio/match0.mp3",
  "./assets/audio/match1.mp3",
  "./assets/audio/match2.mp3",
  "./assets/audio/match3.mp3",
  "./assets/audio/miss.mp3",
  "./assets/audio/shuffle.mp3",
  "./assets/audio/slide.mp3",
  "./assets/audio/tap.mp3",
  "./assets/audio/tick.mp3",
  "./assets/audio/tile.mp3",
  "./assets/audio/undo.mp3",
  "./assets/audio/win.mp3",
  "./assets/audio/track0.mp3",
  "./assets/audio/track1.mp3",
  "./assets/audio/track2.mp3",
  "./assets/audio/track3.mp3",
  "./assets/audio/track4.mp3",
  "./assets/audio/track5.mp3",
  "./assets/audio/track6.mp3",
  "./assets/audio/track7.mp3",
  "./assets/audio/track8.mp3",
];

for (const [suit, count] of Object.entries({ wan: 9, tiao: 9, tong: 9, feng: 4, jian: 3 })) {
  for (let i = 1; i <= count; i++) APP_SHELL.push('./assets/images/tiles/' + suit + '_' + i + '.png');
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

// 牌图、美术与音频优先使用本版本缓存，页面与脚本优先联网。离线时入口带查询参数也能命中。
async function load(request, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url);
  if (cached && /\.(png|ico|mp3)$/i.test(url)) return cached;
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
