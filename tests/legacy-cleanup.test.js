import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { cleanupLegacyWebState } from '../js/legacy-cleanup.js';

test('清理旧版 Service Worker 注册与 mahjong 相关缓存，不影响其他站点缓存', async () => {
  const unregister = jest.fn().mockResolvedValue(true);
  const nav = { serviceWorker: { getRegistrations: jest.fn().mockResolvedValue([{ unregister }, { unregister }]) } };
  const deleted = [];
  const cacheStorage = {
    keys: jest.fn().mockResolvedValue(['mahjong-go:https://example.com/:v2', 'mahjong-go:https://example.com/:v3', 'mahjong-v1', 'other-app-cache']),
    delete: jest.fn(key => { deleted.push(key); return Promise.resolve(true); }),
  };
  await cleanupLegacyWebState(nav, cacheStorage);
  expect(nav.serviceWorker.getRegistrations).toHaveBeenCalledTimes(1);
  expect(unregister).toHaveBeenCalledTimes(2);
  expect(deleted).toEqual(['mahjong-go:https://example.com/:v2', 'mahjong-go:https://example.com/:v3', 'mahjong-v1']);
});

test('缺少 Service Worker 或缓存 API、或接口报错时安全忽略', async () => {
  await expect(cleanupLegacyWebState(null, null)).resolves.toBeUndefined();
  const nav = { serviceWorker: { getRegistrations: jest.fn().mockRejectedValue(new Error('denied')) } };
  const cacheStorage = { keys: jest.fn().mockRejectedValue(new Error('denied')) };
  await expect(cleanupLegacyWebState(nav, cacheStorage)).resolves.toBeUndefined();
});

test('sw.js 一次性清理线程清空旧缓存、注销自身并刷新旧页面', async () => {
  const listeners = {};
  const deleted = [];
  const unregister = jest.fn().mockResolvedValue(true);
  const navigate = jest.fn().mockResolvedValue(undefined);
  const self = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: jest.fn().mockResolvedValue(undefined),
    registration: { unregister },
    clients: { matchAll: jest.fn().mockResolvedValue([{ url: 'http://example.test/mahjong-go/', navigate }]) },
  };
  const cacheStorage = {
    keys: jest.fn().mockResolvedValue(['mahjong-go:http://example.test/:v2', 'other-cache']),
    delete: jest.fn(key => { deleted.push(key); return Promise.resolve(true); }),
  };
  runInNewContext(readFileSync(join(__dirname, '../sw.js'), 'utf8'), { self, caches: cacheStorage, Promise });
  let waited;
  listeners.install({ waitUntil: promise => { waited = promise; } });
  await waited;
  expect(self.skipWaiting).toHaveBeenCalled();
  listeners.activate({ waitUntil: promise => { waited = promise; } });
  await waited;
  expect(deleted).toEqual(['mahjong-go:http://example.test/:v2']);
  expect(unregister).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith('http://example.test/mahjong-go/');
});
