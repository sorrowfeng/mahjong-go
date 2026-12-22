// main.js — 浏览器入口。直接启动 App（桌面端 MahjongGame 的 Web 版）。
import { App } from './app.js';
import { cleanupLegacyWebState } from './legacy-cleanup.js';

let app = null;

cleanupLegacyWebState();
if (typeof window !== 'undefined') {
  // 旧的 Service Worker 在当前页面卸载前仍可能把新资源写回旧缓存，加载完成后再清一次。
  const cleanAgain = () => setTimeout(() => cleanupLegacyWebState(), 200);
  if (document.readyState === 'complete') cleanAgain();
  else window.addEventListener('load', cleanAgain, { once: true });
}

function boot() {
  const root = document.getElementById('app');
  if (!root) return;
  app = new App(root);
  app.start();
  window.__mahjongApp = app;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

export { app };