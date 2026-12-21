// main.js — 浏览器入口。直接启动 App（桌面端 MahjongGame 的 Web 版）。
import { App } from './app.js';

let app = null;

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
